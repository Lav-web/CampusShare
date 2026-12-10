
import { useEffect, useState } from 'react';
import campusShareApi from '../api/campusShareApi';

function AdminKits() {
  const [kits, setKits] = useState([]);
  const [availableComponents, setAvailableComponents] = useState([]);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [error, setError] = useState('');
  const [formMessage, setFormMessage] = useState('');

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [selectedComponentIds, setSelectedComponentIds] = useState([]);

  async function fetchData() {
    try {
      const [kitsResponse, componentsResponse] = await Promise.all([
        campusShareApi.get('/admin/kits'),
        campusShareApi.get('/admin/components')
      ]);

      setKits(kitsResponse.data.kits || []);
      setAvailableComponents(
        componentsResponse.data.components || []
      );
      setError('');
    } catch (err) {
      setError(
        err.response?.data?.message ||
        'Unable to load kit information.'
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchData();
  }, []);

  function handleComponentChange(componentId) {
    setSelectedComponentIds((previous) => {
      if (previous.includes(componentId)) {
        return previous.filter((id) => id !== componentId);
      }

      return [...previous, componentId];
    });
  }

  async function handleCreateKit(event) {
    event.preventDefault();

    setFormMessage('');

    if (!name.trim()) {
      setFormMessage('Please enter a kit name.');
      return;
    }

    if (selectedComponentIds.length === 0) {
      setFormMessage('Please select at least one component.');
      return;
    }

    try {
      setSubmitting(true);

      await campusShareApi.post('/admin/kits', {
        name: name.trim(),
        description: description.trim(),
        component_ids: selectedComponentIds.map(Number)
      });

      setFormMessage('Kit created successfully!');
      setName('');
      setDescription('');
      setSelectedComponentIds([]);

      await fetchData();

    } catch (err) {
      setFormMessage(
        err.response?.data?.message ||
        'Unable to create kit.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return <div className="page-container"><h2>Loading kits...</h2></div>;
  }

  if (error) {
    return (
      <div className="page-container">
        <h1>Kit Management</h1>
        <p>{error}</p>
      </div>
    );
  }

  return (
    <div className="page-container">
      <h1>Kit Management</h1>
      <p>View and manage CampusShare resource kits.</p>

      {/* Create Kit Form */}
      <div style={{
        background: '#ffffff',
        padding: '24px',
        marginBottom: '30px',
        borderRadius: '10px',
        border: '1px solid #e5e7eb'
      }}>
        <h2>Create New Kit</h2>

        <form onSubmit={handleCreateKit}>
          <div style={{ marginBottom: '18px' }}>
            <label><strong>Kit Name</strong></label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Enter kit name"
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

          <div style={{ marginBottom: '18px' }}>
            <label><strong>Description</strong></label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe this kit"
              rows="3"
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

          <div style={{ marginBottom: '18px' }}>
            <strong>Select Components</strong>
            <p style={{ color: '#6b7280' }}>
              Only currently available components are shown.
            </p>

            {availableComponents.length === 0 ? (
              <p>No available components to select.</p>
            ) : (
              availableComponents.map((component) => (
                <label
                  key={component.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    padding: '10px',
                    borderBottom: '1px solid #f0f0f0',
                    cursor: 'pointer'
                  }}
                >
                  <input
                    type="checkbox"
                    checked={selectedComponentIds.includes(component.id)}
                    onChange={() =>
                      handleComponentChange(component.id)
                    }
                  />

                  <span>
                    <strong>{component.name}</strong>
                    <span style={{ color: '#6b7280' }}>
                      {' '}({component.serial_number})
                    </span>
                  </span>
                </label>
              ))
            )}
          </div>

          <p>
            <strong>Selected:</strong> {selectedComponentIds.length} component(s)
          </p>

          {formMessage && (
            <p style={{
              color: formMessage.includes('successfully')
                ? '#15803d'
                : '#dc2626'
            }}>
              {formMessage}
            </p>
          )}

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
            {submitting ? 'Creating...' : 'Create Kit'}
          </button>
        </form>
      </div>

      {/* Existing Kits */}
      <h2>All Kits ({kits.length})</h2>

      {kits.length === 0 ? (
        <p>No kits have been created yet.</p>
      ) : (
        kits.map((kit) => (
          <div
            key={kit.kit_id}
            style={{
              background: '#ffffff',
              padding: '20px',
              marginBottom: '20px',
              borderRadius: '10px',
              border: '1px solid #e5e7eb'
            }}
          >
            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '10px'
            }}>
              <h2>{kit.kit_name}</h2>

              <span style={{
                padding: '5px 12px',
                borderRadius: '20px',
                background: kit.is_active ? '#dcfce7' : '#fee2e2',
                color: kit.is_active ? '#166534' : '#991b1b'
              }}>
                {kit.is_active ? 'Active' : 'Inactive'}
              </span>
            </div>

            <p>{kit.description || 'No description available.'}</p>
            <p><strong>Kit ID:</strong> {kit.kit_id}</p>

            <h3>Components ({kit.components.length})</h3>

            {kit.components.length === 0 ? (
              <p>No components assigned to this kit.</p>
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
                  {kit.components.map((component) => (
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
        ))
      )}
    </div>
  );
}

export default AdminKits;
