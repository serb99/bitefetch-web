import { Header } from './components/Header'
import { Routes, Route } from 'react-router-dom';
import Home from './pages/Home';
import Login from './pages/Login';
import RestaurantPage from './pages/RestaurantPage';

function App() {
  return (
    <>
      <Header />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<Login />} />
        <Route path="/restaurants/:id" element={<RestaurantPage />} />
      </Routes>
    </>
  )
}

export default App
