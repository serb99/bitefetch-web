import { Header } from './components/Header'
import { Routes, Route, Navigate } from 'react-router-dom';
import Home from './pages/Home';
import Login from './pages/Login';
import RestaurantPage from './pages/RestaurantPage';
import AddressesPage from './pages/AddressesPage';
import OrderPage from './pages/OrderPage';
import CartPage from './pages/CartPage';
import OrdersPage from './pages/OrdersPage';
import OwnerBoardPage from './pages/OwnerBoardPage';
import ChatsPage from './pages/ChatsPage';
import SignupPage from './pages/SignupPage';
import { ActivatePage, DeleteAccountPage, ForgotPasswordPage, ReapplyPage, ResetPasswordPage } from './pages/AccountPages';
import { OwnerMenuPage, OwnerRestaurantPage } from './pages/OwnerPages';
import CourierPage from './pages/CourierPage';
import {
  AdminApplications, AdminCancelRequests, AdminFleet, AdminIncidents, AdminLayout, AdminOrderDetail, AdminOrders,
  AdminSettings, AdminUsers,
} from './pages/AdminPages';

function App() {
  return (
    <>
      <Header />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<Login />} />
        {/* Accounts */}
        <Route path="/signup" element={<SignupPage />} />
        <Route path="/activate" element={<ActivatePage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/reapply" element={<ReapplyPage />} />
        <Route path="/account/delete" element={<DeleteAccountPage />} />
        {/* customer */}
        <Route path="/restaurants/:id" element={<RestaurantPage />} />
        <Route path="/addresses" element={<AddressesPage />} />
        <Route path="/cart" element={<CartPage />} />
        <Route path="/orders" element={<OrdersPage />} />
        <Route path="/orders/:id" element={<OrderPage />} />
        {/* owner */}
        <Route path="/owner/orders" element={<OwnerBoardPage />} />
        <Route path="/owner/menu" element={<OwnerMenuPage />} />
        <Route path="/owner/restaurant" element={<OwnerRestaurantPage />} />
        {/* courier */}
        <Route path="/courier" element={<CourierPage />} />
        {/* admin */}
        <Route path="/admin" element={<AdminLayout />}>
          <Route index element={<Navigate to="applications" replace />} />
          <Route path="applications" element={<AdminApplications />} />
          <Route path="users" element={<AdminUsers />} />
          <Route path="orders" element={<AdminOrders />} />
          <Route path="orders/:id" element={<AdminOrderDetail />} />
          <Route path="incidents" element={<AdminIncidents />} />
          <Route path="cancel-requests" element={<AdminCancelRequests />} />
          <Route path="settings" element={<AdminSettings />} />
          <Route path="fleet" element={<AdminFleet />} />
        </Route>
        {/* everyone but couriers */}
        <Route path="/chats" element={<ChatsPage />} />
        <Route path="/chats/:id" element={<ChatsPage />} />
      </Routes>
    </>
  )
}

export default App
