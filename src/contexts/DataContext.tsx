import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { Item, FreeItem, RentalRequest, Rental, DEMO_ITEMS, DEMO_FREE_ITEMS } from '@/types';
import { auth, db } from '@/lib/firebase';
import { onAuthStateChanged } from 'firebase/auth';
import {
  collection,
  getDocs,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  serverTimestamp,
  query,
  where,
  onSnapshot,
  runTransaction
} from 'firebase/firestore';

interface DataContextType {
  items: Item[];
  freeItems: FreeItem[];
  requests: RentalRequest[];
  rentals: Rental[];
  loading: boolean;
  addItem: (item: Omit<Item, 'id' | 'createdAt'>) => Promise<void>;
  addFreeItem: (item: Omit<FreeItem, 'id' | 'createdAt'>) => Promise<void>;
  updateFreeItem: (id: string, updates: Partial<FreeItem>) => void;
  updateItem: (id: string, updates: Partial<Item>) => void; // Added missing updateItem
  deleteItem: (id: string) => Promise<void>;
  deleteFreeItem: (id: string) => Promise<void>;
createRequest: (
  request: Omit<RentalRequest, 'id' | 'createdAt' | 'status'>
) => Promise<string>;updateRequest: (
  id: string,
  status: 'accepted' | 'rejected'
) => Promise<void>;  getSellerItems: (sellerId: string) => Item[];
  getSellerFreeItems: (sellerId: string) => FreeItem[];
  getSellerRequests: (sellerId: string) => RentalRequest[];
  getBuyerRentals: (buyerId: string) => Rental[];
  cleanupNonSvecwData: () => Promise<{ deletedUsers: number; deletedItems: number }>;
}

const DataContext = createContext<DataContextType | undefined>(undefined);

export const useData = () => {
  const context = useContext(DataContext);
  if (!context) {
    throw new Error('useData must be used within a DataProvider');
  }
  return context;
};

// Initialize demo items with fake seller info
const initializeDemoItems = (): Item[] => {
  return DEMO_ITEMS.map((item, index) => ({
    ...item,
    id: `demo-${index}`,
    sellerId: 'demo-seller',
    sellerName: 'Campus Store',
    sellerContact: '+91 9876543210',
    createdAt: new Date(),
  }));
};

const initializeDemoFreeItems = (): FreeItem[] => {
  return DEMO_FREE_ITEMS.map((item, index) => ({
    ...item,
    id: `demo-free-${index}`,
    sellerId: 'demo-seller',
    sellerName: 'Campus Library',
    sellerContact: '+91 9876543210',
    createdAt: new Date(),
  }));
};



export const DataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [items, setItems] = useState<Item[]>([]);
  const [freeItems, setFreeItems] = useState<FreeItem[]>([]);
  const [requests, setRequests] = useState<RentalRequest[]>([]);
  const [rentals, setRentals] = useState<Rental[]>([]);
  const [loading, setLoading] = useState(true);
  const requestSubmissions = useRef(new Map<string, Promise<string>>());

  // Use auth context if available, otherwise fallback (we'll assume auth wrapper handles waiting)
const [currentUserId, setCurrentUserId] = useState<string | null>(
  auth.currentUser?.uid ?? null
);

useEffect(() => {
  const unsubscribe = onAuthStateChanged(auth, (user) => {
    setCurrentUserId(user?.uid ?? null);
  });

  return unsubscribe;
}, []);
  const fetchData = async () => {
    try {
      setLoading(true);

      // Fetch Items
      const itemsSnapshot = await getDocs(collection(db, 'items'));
      const fetchedItems: Item[] = itemsSnapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      } as Item));
      setItems(fetchedItems);

      // Fetch Free Items
      const freeItemsSnapshot = await getDocs(collection(db, 'freeItems'));
      const fetchedFreeItems: FreeItem[] = freeItemsSnapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      } as FreeItem));
      setFreeItems(fetchedFreeItems);

      // Fetch rentals where the logged-in user is the buyer or seller
if (currentUserId) {
  const buyerRentalsQuery = query(
    collection(db, 'rentals'),
    where('buyerId', '==', currentUserId)
  );

  const sellerRentalsQuery = query(
    collection(db, 'rentals'),
    where('sellerId', '==', currentUserId)
  );

  const [buyerSnapshot, sellerSnapshot] = await Promise.all([
    getDocs(buyerRentalsQuery),
    getDocs(sellerRentalsQuery)
  ]);

  const rentalMap = new Map<string, Rental>();

  buyerSnapshot.docs.forEach(rentalDoc => {
    rentalMap.set(rentalDoc.id, {
      id: rentalDoc.id,
      ...rentalDoc.data()
    } as Rental);
  });

  sellerSnapshot.docs.forEach(rentalDoc => {
    rentalMap.set(rentalDoc.id, {
      id: rentalDoc.id,
      ...rentalDoc.data()
    } as Rental);
  });

  setRentals(Array.from(rentalMap.values()));
}

    } catch (error) {
      console.error("Error fetching data:", error);
    } finally {
      setLoading(false);
    }
  };

  // useEffect(() => {
  //   fetchData();
  //   // Load local storage for requests/rentals as they aren't in backend yet
  //   // NOTE: In a full app, these should also be in Firestore 'requests' and 'rentals' collections.
  //   // const storedRequests = localStorage.getItem('uniswap_requests');
  //   // const storedRentals = localStorage.getItem('uniswap_rentals');
  //   // if (storedRequests) setRequests(JSON.parse(storedRequests));
  //   // if (storedRentals) setRentals(JSON.parse(storedRentals));
  // }, []);

  useEffect(() => {
  fetchData();

  if (!currentUserId) {
    setRequests([]);
    return;
  }

  // Listen for requests where the current user is the seller.
  const sellerQuery = query(
    collection(db, 'rentalRequests'),
    where('sellerId', '==', currentUserId)
  );

  // Listen for requests where the current user is the buyer.
  const buyerQuery = query(
    collection(db, 'rentalRequests'),
    where('buyerId', '==', currentUserId)
  );

  let sellerRequests: RentalRequest[] = [];
  let buyerRequests: RentalRequest[] = [];

  const updateCombinedRequests = () => {
    const combined = new Map<string, RentalRequest>();

    [...sellerRequests, ...buyerRequests].forEach(request => {
      combined.set(request.id, request);
    });

    setRequests(Array.from(combined.values()));
  };

  const unsubscribeSeller = onSnapshot(
    sellerQuery,
    snapshot => {
      sellerRequests = snapshot.docs.map(requestDoc => ({
        id: requestDoc.id,
        ...requestDoc.data(),
        createdAt: requestDoc.data().createdAt?.toDate()
          ?? new Date(),
      } as RentalRequest));

      updateCombinedRequests();
    },
    error => {
      console.error('Seller request listener error:', error);
    }
  );

  const unsubscribeBuyer = onSnapshot(
    buyerQuery,
    snapshot => {
      buyerRequests = snapshot.docs.map(requestDoc => ({
        id: requestDoc.id,
        ...requestDoc.data(),
        createdAt: requestDoc.data().createdAt?.toDate()
          ?? new Date(),
      } as RentalRequest));

      updateCombinedRequests();
    },
    error => {
      console.error('Buyer request listener error:', error);
    }
  );

  return () => {
    unsubscribeSeller();
    unsubscribeBuyer();
  };
}, [currentUserId]);

  /* Removed saveItems helpers for Items, but need them for Request/Rentals as they are local-only for now */
  // const saveRequests = (newRequests: RentalRequest[]) => {
  //   setRequests(newRequests);
  //   localStorage.setItem('uniswap_requests', JSON.stringify(newRequests));
  // };

  const saveRentals = (newRentals: Rental[]) => {
    setRentals(newRentals);
    localStorage.setItem('uniswap_rentals', JSON.stringify(newRentals));
  };

  const addItem = async (item: Omit<Item, 'id' | 'createdAt'>) => {
    try {
      const newItem = {
        ...item,
        createdAt: new Date(), // Firestore will convert this to Timestamp, we might need a converter or simple cast
        sellerId: auth.currentUser?.uid || 'unknown', // Enforce real seller ID
      };
      const docRef = await addDoc(collection(db, 'items'), newItem);

      // Update local state
      setItems(prev => [...prev, { ...newItem, id: docRef.id } as any]);
    } catch (e) {
      console.error("Error adding item:", e);
    }
  };

  const updateItem = async (id: string, updates: Partial<Item>) => {
    try {
      await updateDoc(doc(db, 'items', id), updates);
      setItems(prev => prev.map(i => i.id === id ? { ...i, ...updates } : i));
    } catch (e) {
      console.error("Error updating item:", e);
    }
  };

  const deleteItem = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'items', id));
      setItems(prev => prev.filter(i => i.id !== id));
    } catch (e) {
      console.error("Error deleting item:", e);
    }
  };

  const addFreeItem = async (item: Omit<FreeItem, 'id' | 'createdAt'>) => {
    try {
      const newItem = {
        ...item,
        createdAt: new Date(),
        sellerId: auth.currentUser?.uid || 'unknown',
      };
      const docRef = await addDoc(collection(db, 'freeItems'), newItem);

      // Update local state
      setFreeItems(prev => [...prev, { ...newItem, id: docRef.id } as any]);
    } catch (e) {
      console.error("Error adding free item:", e);
    }
  };

  const updateFreeItem = async (id: string, updates: Partial<FreeItem>) => {
    try {
      await updateDoc(doc(db, 'freeItems', id), updates);
      setFreeItems(prev => prev.map(i => i.id === id ? { ...i, ...updates } : i));
    } catch (e) {
      console.error("Error updating free item:", e);
    }
  };

  const deleteFreeItem = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'freeItems', id));
      setFreeItems(prev => prev.filter(i => i.id !== id));
    } catch (e) {
      console.error("Error deleting free item:", e);
    }
  };

  const cleanupNonSvecwData = async () => {
    try {
      console.log("Starting data cleanup...");
      const usersSnapshot = await getDocs(collection(db, 'users'));
      const invalidUserIds: string[] = [];
      let deletedUsers = 0;
      let deletedItems = 0;

      for (const userDoc of usersSnapshot.docs) {
        const userData = userDoc.data();
        if (userData.email && !userData.email.endsWith('@svecw.edu.in')) {
          invalidUserIds.push(userDoc.id);
          await deleteDoc(doc(db, 'users', userDoc.id));
          deletedUsers++;
        }
      }

      if (invalidUserIds.length > 0) {
        // Delete items from invalid users
        const itemsSnapshot = await getDocs(collection(db, 'items'));
        for (const itemDoc of itemsSnapshot.docs) {
          const itemData = itemDoc.data();
          if (invalidUserIds.includes(itemData.sellerId)) {
            await deleteDoc(doc(db, 'items', itemDoc.id));
            deletedItems++;
          }
        }

        // Delete free items from invalid users
        const freeItemsSnapshot = await getDocs(collection(db, 'freeItems'));
        for (const freeDoc of freeItemsSnapshot.docs) {
          const freeData = freeDoc.data();
          if (invalidUserIds.includes(freeData.sellerId)) {
            await deleteDoc(doc(db, 'freeItems', freeDoc.id));
            deletedItems++;
          }
        }
      }

      console.log(`Cleanup complete: ${deletedUsers} users and ${deletedItems} items deleted.`);
      fetchData(); // Refresh local list
      return { deletedUsers, deletedItems };
    } catch (error) {
      console.error("Cleanup failed", error);
      return { deletedUsers: 0, deletedItems: 0 };
    }
  };

 const createRequest = async (
  request: Omit<RentalRequest, 'id' | 'createdAt' | 'status'>
): Promise<string> => {
  const currentUser = auth.currentUser;

  if (!currentUser) {
    throw new Error('You must be logged in to request an item.');
  }

  if (request.buyerId !== currentUser.uid) {
    throw new Error('Invalid buyer identity.');
  }

  if (request.requestedQuantity <= 0 ||
      request.durationDays <= 0) {
    throw new Error('Quantity and duration must be positive.');
  }

  if (typeof request.sellerId !== 'string' || !request.sellerId) {
    throw new Error('The item does not have a valid seller.');
  }

  const itemType = request.itemType ?? 'rental';
  const requestKey = `${currentUser.uid}:${itemType}:${request.itemId}`;
  const inFlightSubmission = requestSubmissions.current.get(requestKey);
  if (inFlightSubmission) {
    return inFlightSubmission;
  }

  const submission = (async () => {
    const existingRequests = await getDocs(query(
      collection(db, 'rentalRequests'),
      where('buyerId', '==', currentUser.uid),
      where('itemId', '==', request.itemId)
    ));
    const pendingRequest = existingRequests.docs.find(requestDoc => {
      const data = requestDoc.data();
      return data.status === 'pending'
        && (data.itemType ?? 'rental') === itemType;
    });

    if (pendingRequest) {
      return pendingRequest.id;
    }

    const requestRef = await addDoc(collection(db, 'rentalRequests'), {
      ...request,
      status: 'pending',
      createdAt: serverTimestamp()
    });
    return requestRef.id;
  })();

  requestSubmissions.current.set(requestKey, submission);
  try {
    return await submission;
  } finally {
    if (requestSubmissions.current.get(requestKey) === submission) {
      requestSubmissions.current.delete(requestKey);
    }
  }
};

  const updateRequest = async (
  id: string,
  status: 'accepted' | 'rejected'
) => {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('You must be logged in to respond to a request.');
  }

  const requestRef = doc(db, 'rentalRequests', id);
  const createdRental = await runTransaction(db, async transaction => {
    const requestSnapshot = await transaction.get(requestRef);
    if (!requestSnapshot.exists()) {
      throw new Error('Request not found.');
    }

    const request = requestSnapshot.data() as RentalRequest;
    if (request.sellerId !== currentUser.uid) {
      throw new Error('You are not allowed to respond to this request.');
    }
    if (request.status !== 'pending') {
      throw new Error('This request has already been processed.');
    }

    if (status === 'rejected') {
      transaction.update(requestRef, { status });
      return null;
    }

    const isFreeItem = request.itemType === 'free';
    const itemRef = doc(
      db,
      isFreeItem ? 'freeItems' : 'items',
      request.itemId
    );
    const itemSnapshot = await transaction.get(itemRef);
    if (!itemSnapshot.exists()) {
      throw new Error('Item not found.');
    }

    const itemData = itemSnapshot.data();
    const availableQuantity = itemData.quantity;
    if (
      typeof availableQuantity !== 'number' ||
      availableQuantity < request.requestedQuantity
    ) {
      throw new Error('There is not enough quantity available.');
    }

    const startDate = new Date();
    const endDate = new Date(startDate);
    endDate.setDate(startDate.getDate() + (request.durationDays || 1));

    const rentalRef = doc(collection(db, 'rentals'));
    const rental: Rental = {
      id: rentalRef.id,
      requestId: id,
      itemId: request.itemId,
      itemName: request.itemName,
      buyerId: request.buyerId,
      sellerId: request.sellerId,
      quantity: request.requestedQuantity,
      pricePerDay: itemData.pricePerDay ?? 0,
      status: 'active',
      startDate,
      endDate
    };

    transaction.set(rentalRef, {
      ...rental,
      createdAt: serverTimestamp()
    });
    transaction.update(itemRef, {
      quantity: availableQuantity - request.requestedQuantity,
      availability: availableQuantity - request.requestedQuantity > 0
    });
    transaction.update(requestRef, { status });
    return rental;
  });

  if (createdRental) {
    setRentals(prev => [...prev, createdRental]);
  }

  // Update the request status locally; the snapshot listener will keep it in sync.
  setRequests(prev =>
    prev.map(r =>
      r.id === id ? { ...r, status } : r
    )
  );
};

  const getSellerItems = (sellerId: string) =>
    items.filter(item => item.sellerId === sellerId);

  const getSellerFreeItems = (sellerId: string) =>
    freeItems.filter(item => item.sellerId === sellerId);

  const getSellerRequests = (sellerId: string) => {
    const uniqueRequests = new Map<string, RentalRequest>();

    requests
      .filter(request => request.sellerId === sellerId)
      .forEach(request => {
        const key = `${request.buyerId}:${request.itemType ?? 'rental'}:${request.itemId}`;
        const previous = uniqueRequests.get(key);
        const requestTime = request.createdAt.getTime();
        const previousTime = previous?.createdAt.getTime() ?? -1;

        if (
          !previous
          || requestTime > previousTime
          || (
            requestTime === previousTime
            && previous.status === 'pending'
            && request.status !== 'pending'
          )
        ) {
          uniqueRequests.set(key, request);
        }
      });

    return Array.from(uniqueRequests.values());
  };

  const getBuyerRentals = (buyerId: string) =>
    rentals.filter(rental => rental.buyerId === buyerId);

  return (
    <DataContext.Provider value={{
      items,
      freeItems,
      requests,
      rentals,
      loading,
      addItem,
      updateItem,
      deleteItem,
      addFreeItem,
      updateFreeItem,
      deleteFreeItem,
      createRequest,
      updateRequest,
      getSellerItems,
      getSellerFreeItems,
      getSellerRequests,
      getBuyerRentals,
      cleanupNonSvecwData,
    }}>
      {children}
    </DataContext.Provider>
  );
};
