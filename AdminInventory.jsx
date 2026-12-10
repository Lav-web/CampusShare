
import { useEffect, useState } from 'react';
import campusShareApi from '../api/campusShareApi';

function AdminInventory() {
  const [inventory, setInventory] = useState([]);
  const [components, setComponents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    async function fetchInventory() {
      try {
        const response = await campusShareApi.get('/admin/inventory');

        setInventory(response.data.inventory_summary || []);
        setComponents(response.data.components_needing_attention || []);
      } catch (err) {
        setError(
          err.response?.data?.message ||
          'Unable to load inventory information.'
        );
      } finally {
        setLoading(false);
      }
    }

    fetchInventory();
  }, []);

  if (loading) {
    return <div><h2>Loading inventory...</h2></div>;
  }

  if (error) {
    return <div><h2>Inventory</h2><p>{error}</p></div>;
  }

  return (
    <div className="page-container">
      <h1>Inventory Management</h1>
      <p>Overview of CampusShare resource inventory.</p>

      <h2>Inventory Summary</h2>

      <table>
        <thead>
          <tr>
            <th>Status</th>
            <th>Quantity</th>
          </tr>
        </thead>

        <tbody>
          {inventory.map((item) => (
            <tr key={item.status}>
              <td>{item.status}</td>
              <td>{item.count}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>Components Needing Attention</h2>

      {components.length === 0 ? (
        <p>No components currently need attention.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Component</th>
              <th>Serial Number</th>
              <th>Status</th>
            </tr>
          </thead>

          <tbody>
            {components.map((component) => (
              <tr key={component.id}>
                <td>{component.name}</td>
                <td>{component.serial_number}</td>
                <td>{component.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

export default AdminInventory;
