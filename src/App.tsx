import { Header } from './components/Header'
import { Routes, Route } from 'react-router-dom';
import Home from './pages/Home';
import Login from './pages/Login';
import RestaurantPage from './pages/RestaurantPage';
import AddressesPage from './pages/AddressesPage';
import OrderPage from './pages/OrderPage';
import CartPage from './pages/CartPage';
import OrdersPage from './pages/OrdersPage';
import OwnerBoardPage from './pages/OwnerBoardPage';

function App() {
  return (
    <>
      <Header />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<Login />} />
        <Route path="/restaurants/:id" element={<RestaurantPage />} />
        <Route path="/addresses" element={<AddressesPage />} />
        <Route path="/cart" element={<CartPage />} />
        <Route path="/orders" element={<OrdersPage />} />
        <Route path="/orders/:id" element={<OrderPage />} />
        <Route path="/owner/orders" element={<OwnerBoardPage />} />
      </Routes>
    </>
  )
}

export default App
