
import { useEffect, useState } from 'react';
import campusShareApi from '../api/campusShareApi';

function AdminReservations() {
  const [reservations, setReservations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    async function fetchReservations() {
      try {
        const response = await campusShareApi.get('/admin/reservations');

        setReservations(response.data.reservations || []);
      } catch (err) {
        setError(
          err.response?.data?.message ||
          'Unable to load reservation records.'
        );
      } finally {
        setLoading(false);
      }
    }

    fetchReservations();
  }, []);

  if (loading) {
    return <div><h2>Loading reservations...</h2></div>;
  }

  if (error) {
    return (
      <div className="page-container">
        <h2>Reservation Management</h2>
        <p>{error}</p>
      </div>
    );
  }

  return (
    <div className="page-container">
      <h1>Reservation Management</h1>
      <p>View and monitor all student reservations.</p>

      <h2>All Reservations ({reservations.length})</h2>

      {reservations.length === 0 ? (
        <p>No reservations found.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>ID</th>
              <th>Student</th>
              <th>Kit</th>
              <th>Components</th>
              <th>Reserved On</th>
              <th>Due Date</th>
              <th>Status</th>
            </tr>
          </thead>

          <tbody>
            {reservations.map((reservation) => (
              <tr key={reservation.reservation_id}>
                <td>#{reservation.reservation_id}</td>

                <td>
                  <strong>{reservation.student_name}</strong>
                  <br />
                  {reservation.student_email}
                </td>

                <td>{reservation.kit_name}</td>

                <td>
                  {reservation.component_count}
                  <br />
                  <small>
                    {reservation.components
                      .map((component) => component.name)
                      .join(', ')}
                  </small>
                </td>

                <td>
                  {new Date(reservation.reserved_at).toLocaleDateString()}
                </td>

                <td>
                  {new Date(reservation.due_at).toLocaleDateString()}
                </td>

                <td>
                  {reservation.status.toUpperCase()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

export default AdminReservations;
