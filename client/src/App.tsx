import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import InstancesList from './pages/InstancesList';
import CreateInstance from './pages/CreateInstance';
import InstanceDetails from './pages/InstanceDetails';
import Setup from './pages/Setup';
import Dashboard from './pages/Dashboard';
import Query from './pages/Query';

function App() {
  return (
    <BrowserRouter>
      <div className="min-h-screen">
        <Routes>
          {/* New multi-instance routes */}
          <Route path="/" element={<Navigate to="/instances" replace />} />
          <Route path="/instances" element={<InstancesList />} />
          <Route path="/instances/new" element={<CreateInstance />} />
          <Route path="/instances/:id" element={<InstanceDetails />} />
          
          {/* Legacy single-instance routes (for backward compatibility) */}
          <Route path="/setup" element={<Setup onStarted={() => {}} />} />
          <Route path="/dashboard" element={<Dashboard onQueryClick={() => {}} />} />
          <Route path="/query" element={<Query onBackClick={() => {}} />} />
          
          {/* Catch all - redirect to instances list */}
          <Route path="*" element={<Navigate to="/instances" replace />} />
        </Routes>
      </div>
    </BrowserRouter>
  );
}

export default App;
