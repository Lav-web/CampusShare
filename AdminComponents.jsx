
import { useEffect, useState } from 'react';
import campusShareApi from '../api/campusShareApi';

function AdminComponents() {
  const [components, setComponents] = useState([]);
  const [loading, setLoading] = useState(true);

  const [name, setName] = useState('');
  const [serialNumber, setSerialNumber] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function fetchComponents() {
    try {
      const response = await campusShareApi.get('/admin/components/all');
      setComponents(response.data.components || []);
      setError('');
    } catch (err) {
      setError(
        err.response?.data?.message ||
        'Unable to load components.'
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchComponents();
  }, []);

  async function handleAddComponent(event) {
    event.preventDefault();
    setMessage('');
    setError('');

    if (!name.trim() || !serialNumber.trim()) {
      setError('Please enter both component name and serial number.');
      return;
    }

    try {
      setSubmitting(true);

      await campusShareApi.post('/admin/components', {
        name: name.trim(),
        serial_number: serialNumber.trim()
      });

      setMessage('Component added successfully!');
      setName('');
      setSerialNumber('');

      await fetchComponents();

    } catch (err) {
      setError(
        err.response?.data?.message ||
        'Unable to add component.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStatusChange(componentId, newStatus) {
    setMessage('');
    setError('');

    try {
      await campusShareApi.patch(
        `/admin/components/${componentId}/status`,
        { status: newStatus }
      );

      setMessage('Component status updated successfully!');
      await fetchComponents();

    } catch (err) {
      setError(
        err.response?.data?.message ||
        'Unable to update component status.'
      );
      await fetchComponents();
    }
  }

  if (loading) {
    return (
      <div className="page-container">
        <h2>Loading components...</h2>
      </div>
    );
  }

  return (
    <div className="page-container">
      <h1>Component Management</h1>
      <p>Add new components and manage their availability.</p>

      {/* Add Component Form */}
      <div style={{
        background: '#ffffff',
        padding: '24px',
        marginBottom: '30px',
        borderRadius: '10px',
        border: '1px solid #e5e7eb'
      }}>
        <h2>Add New Component</h2>

        <form onSubmit={handleAddComponent}>
          <div style={{ marginBottom: '16px' }}>
            <label><strong>Component Name</strong></label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Arduino Uno"
              style={{
                display: 'block',
                width: '100%',
                padding: '10px',
                marginTop: '8px',
                border: '1px solid #d1d5db',
                borderRadius: '6px',
                boxSizing: 'border-box'
              }}
            />
          </div>

          <div style={{ marginBottom: '16px' }}>
            <label><strong>Serial Number</strong></label>
            <input
              type="text"
              value={serialNumber}
              onChange={(e) => setSerialNumber(e.target.value)}
              placeholder="e.g. ARD-003"
              style={{
                display: 'block',
                width: '100%',
                padding: '10px',
                marginTop: '8px',
                border: '1px solid #d1d5db',
                borderRadius: '6px',
                boxSizing: 'border-box'
              }}
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            style={{
              background: '#5d50e6',
              color: '#ffffff',
              padding: '11px 20px',
              border: 'none',
              borderRadius: '6px',
              cursor: submitting ? 'not-allowed' : 'pointer'
            }}
          >
            {submitting ? 'Adding...' : 'Add Component'}
          </button>
        </form>
      </div>

      {message && (
        <p style={{ color: '#15803d' }}>{message}</p>
      )}

      {error && (
        <p style={{ color: '#dc2626' }}>{error}</p>
      )}

      {/* Components Table */}
      <h2>All Components ({components.length})</h2>

      <div style={{
        background: '#ffffff',
        padding: '20px',
        borderRadius: '10px',
        border: '1px solid #e5e7eb',
        overflowX: 'auto'
      }}>
        <table>
          <thead>
            <tr>
              <th>Component</th>
              <th>Serial Number</th>
              <th>Status</th>
              <th>Manage Status</th>
            </tr>
          </thead>

          <tbody>
            {components.map((component) => {
              const isLocked =
                component.status === 'reserved' ||
                component.status === 'borrowed';

              return (
                <tr key={component.id}>
                  <td>{component.name}</td>
                  <td>{component.serial_number}</td>
                  <td>{component.status}</td>
                  <td>
                    {isLocked ? (
                      <span style={{ color: '#6b7280' }}>
                        Cannot change while {component.status}
                      </span>
                    ) : (
                      <select
                        value={component.status}
                        onChange={(e) =>
                          handleStatusChange(
                            component.id,
                            e.target.value
                          )
                        }
                      >
                        <option value="available">Available</option>
                        <option value="maintenance">Maintenance</option>
                        <option value="missing">Missing</option>
                      </select>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {components.length === 0 && (
          <p>No components found.</p>
        )}
      </div>
    </div>
  );
}

export default AdminComponents;
