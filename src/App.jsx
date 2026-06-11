import { BrowserRouter, Routes, Route } from 'react-router-dom'
import Home from './pages/Home'
import Capture from './pages/Capture'
import Tour from './pages/Tour'
import './index.css'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/captura/:propertyId" element={<Capture />} />
        <Route path="/tour/:propertyId" element={<Tour />} />
      </Routes>
    </BrowserRouter>
  )
}
