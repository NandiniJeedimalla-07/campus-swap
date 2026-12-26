import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Bell, ClipboardList, Package, User } from 'lucide-react';

const SellerNotifications = () => {
  const { user } = useAuth();
  const { getSellerRequests } = useData();
  const navigate = useNavigate();
  const requests = getSellerRequests(user?.id ?? '');
  const pendingRequests = requests.filter(request => request.status === 'pending');

  return (
    <DashboardLayout>
      <div className="space-y-6 animate-fade-in">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Notifications</h1>
          <p className="text-muted-foreground mt-1">
            Stay updated with your rental activity
          </p>
        </div>

        {requests.length > 0 ? (
          <div className="space-y-4">
            {pendingRequests.length > 0 && (
              <h2 className="text-lg font-semibold text-foreground">
                New requests ({pendingRequests.length})
              </h2>
            )}
            {requests.map(request => (
              <Card key={request.id} className="border-border/50">
                <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <Package className="h-4 w-4 text-muted-foreground" />
                      <span className="font-medium text-foreground">{request.itemName}</span>
                      <Badge variant={request.status === 'pending' ? 'default' : 'secondary'}>
                        {request.status}
                      </Badge>
                    </div>
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <User className="h-4 w-4" />
                      <span>{request.buyerName} requested {request.requestedQuantity}</span>
                    </div>
                  </div>
                  <Button onClick={() => navigate('/seller/requests')}>
                    <ClipboardList className="mr-2 h-4 w-4" />
                    Manage requests
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        ) : (
          <div className="text-center py-16">
            <Bell className="h-16 w-16 mx-auto text-muted-foreground/30 mb-4" />
            <h3 className="text-lg font-medium text-foreground mb-2">No notifications</h3>
            <p className="text-muted-foreground">
              New rental requests from buyers will appear here.
            </p>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
};

export default SellerNotifications;
