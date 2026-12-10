import { useCallback, useEffect, useState } from 'react';
import Header from '../components/Header';
import campusShareApi from '../api/campusShareApi';

function WaitingList() {
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [message, setMessage] = useState('');

  const fetchQueue = useCallback(async () => {
    try {
      setLoading(true);
      setError('');

      const response = await campusShareApi.get('/queue/mine');
      setEntries(response.data.queue_entries || []);
    } catch (err) {
      if (err.response?.status === 401) {
        localStorage.removeItem('campusshare_token');
        window.location.href = '/login';
        return;
      }

      setError(
        err.response?.data?.message ||
          'Could not load your waiting list. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchQueue();
  }, [fetchQueue]);

  function formatDate(date) {
    if (!date) return 'Not available';

    return new Date(date).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }

  async function handleCancel(queueId) {
    const confirmed = window.confirm(
      'Are you sure you want to leave this waiting list?'
    );

    if (!confirmed) return;

    setBusyId(queueId);
    setMessage('');

    try {
      const response = await campusShareApi.delete(`/queue/${queueId}`);

      setMessage(
        response.data.message || 'Waiting-list entry cancelled.'
      );

      await fetchQueue();
    } catch (err) {
      if (err.response?.status === 401) {
        localStorage.removeItem('campusshare_token');
        window.location.href = '/login';
        return;
      }

      setMessage(
        err.response?.data?.message ||
          'Could not cancel this entry. Please try again.'
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <Header />

      <section className="page-section">
        <div className="section-heading">
          <div>
            <p className="eyebrow">YOUR ACTIVITY</p>
            <h2>My Waiting List</h2>
            <p>
              Track your place in line for currently unavailable kits.
            </p>
          </div>

          <span className="result-count">
            {entries.length}{' '}
            {entries.length === 1 ? 'entry' : 'entries'}
          </span>
        </div>

        {message && (
          <p className="reservation-feedback feedback-success" role="status">
            {message}
          </p>
        )}

        {loading ? (
          <p>Loading your waiting list...</p>
        ) : error ? (
          <div className="reservation-message">
            <p>{error}</p>
            <button type="button" onClick={fetchQueue}>
              Try again
            </button>
          </div>
        ) : entries.length === 0 ? (
          <div className="reservation-message">
            <h3>Your waiting list is empty</h3>
            <p>
              When a kit is unavailable, you can join its waiting list
              from the Project Kits page.
            </p>
            <a className="primary-button" href="/kits">
              Explore project kits →
            </a>
          </div>
        ) : (
          <div className="reservations-list">
            {entries.map((entry) => (
              <article className="reservation-card" key={entry.queue_id}>
                <div className="reservation-card-top">
                  <div>
                    <span className="reservation-id">
                      QUEUE-{entry.queue_id}
                    </span>
                    <h3>{entry.kit_name}</h3>
                    <p>Joined on {formatDate(entry.joined_at)}</p>
                  </div>

                  <span
                    className={`reservation-status ${entry.status}`}
                  >
                    {entry.status}
                  </span>
                </div>

                {entry.status === 'notified' && (
                  <div className="reservation-message">
                    <h3>Your turn! This kit is now available.</h3>
                    <p>
                      You have priority to reserve this kit. Visit the
                      Project Kits page to reserve it.
                    </p>
                    <a className="primary-button" href="/kits">
                      Explore project kits →
                    </a>
                  </div>
                )}

                <div className="reservation-details">
                  {entry.status === 'waiting' && (
                    <div>
                      <span>Queue position</span>
                      <strong>
                        {entry.queue_position != null
                          ? `#${entry.queue_position}`
                          : 'Not available'}
                      </strong>
                    </div>
                  )}

                  <div>
                    <span>Kit ID</span>
                    <strong>KIT-{entry.kit_id}</strong>
                  </div>

                  <div>
                    <span>Status</span>
                    <strong>{entry.status}</strong>
                  </div>
                </div>

                {['waiting', 'notified'].includes(entry.status) && (
                  <div className="reservation-actions">
                    <button
                      type="button"
                      className="reservation-action-button cancel-action"
                      disabled={busyId === entry.queue_id}
                      onClick={() => handleCancel(entry.queue_id)}
                    >
                      {busyId === entry.queue_id
                        ? 'Cancelling...'
                        : 'Leave Waiting List'}
                    </button>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </>
  );
}

export default WaitingList;