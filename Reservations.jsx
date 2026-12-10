
import { useCallback, useEffect, useState } from 'react';
import Header from '../components/Header';
import campusShareApi from '../api/campusShareApi';

function Reservations() {
  const [reservations, setReservations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionErrors, setActionErrors] = useState({});
  const [actionMessages, setActionMessages] = useState({});
  const [busyIds, setBusyIds] = useState([]);
  const [returningId, setReturningId] = useState(null);
  const [componentChoices, setComponentChoices] = useState({});

  const fetchReservations = useCallback(async () => {
    try {
      setLoading(true);
      setError('');

      const response = await campusShareApi.get('/reservations');
      const items = response.data.reservations || [];

      setReservations(items);

      // Default each component to "returned".
      // The user can mark any missing component before submitting.
      setComponentChoices((previous) => {
        const next = { ...previous };

        items.forEach((reservation) => {
          const id = reservation.reservation_id;

          if (!Array.isArray(reservation.components)) return;

          if (!next[id]) {
            next[id] = Object.fromEntries(
              reservation.components.map((component) => [
                component.id,
                'returned',
              ])
            );
          }
        });

        return next;
      });
    } catch (err) {
      console.error('Failed to load reservations:', err);

      if (err.response?.status === 401) {
        localStorage.removeItem('campusshare_token');
        window.location.href = '/login';
        return;
      }

      setError(
        `Could not load reservations: ${
          err.response?.data?.message ||
          err.response?.data?.error ||
          err.message ||
          'Unknown error'
        }`
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchReservations();
  }, [fetchReservations]);

  function formatDate(date) {
    if (!date) return 'Not set';

    return new Date(date).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }

  function updateComponentChoice(reservationId, componentId, choice) {
    setComponentChoices((previous) => ({
      ...previous,
      [reservationId]: {
        ...(previous[reservationId] || {}),
        [componentId]: choice,
      },
    }));
  }

  async function runAction(reservation, action) {
    const id = reservation.reservation_id;

    setBusyIds((previous) => [...previous, id]);
    setActionErrors((previous) => ({ ...previous, [id]: '' }));
    setActionMessages((previous) => ({ ...previous, [id]: '' }));

    try {
      let response;

      if (action === 'checkout') {
        response = await campusShareApi.post(
          `/reservations/${id}/checkout`
        );
      } else if (action === 'cancel') {
        response = await campusShareApi.post(
          `/reservations/${id}/cancel`
        );
      } else if (action === 'return') {
        const components = reservation.components;

        if (!Array.isArray(components) || components.length === 0) {
          throw new Error(
            'Component details are unavailable. Refresh the page and try again.'
          );
        }

        const choices = componentChoices[id] || {};
        const returnedComponentIds = [];
        const missingComponentIds = [];

        components.forEach((component) => {
          if (choices[component.id] === 'missing') {
            missingComponentIds.push(component.id);
          } else {
            returnedComponentIds.push(component.id);
          }
        });

        response = await campusShareApi.post(
          `/reservations/${id}/return`,
          {
            returned_component_ids: returnedComponentIds,
            missing_component_ids: missingComponentIds,
          }
        );
      }

      setActionMessages((previous) => ({
        ...previous,
        [id]:
          response?.data?.message ||
          (action === 'checkout'
            ? 'Kit checked out successfully.'
            : action === 'cancel'
              ? 'Reservation cancelled successfully.'
              : 'Kit return recorded successfully.'),
      }));

      setReturningId(null);
      await fetchReservations();
    } catch (err) {
      if (err.response?.status === 401) {
        localStorage.removeItem('campusshare_token');
        window.location.href = '/login';
        return;
      }

      setActionErrors((previous) => ({
        ...previous,
        [id]:
          err.response?.data?.message ||
          err.response?.data?.error ||
          err.message ||
          'The action could not be completed.',
      }));
    } finally {
      setBusyIds((previous) => previous.filter((item) => item !== id));
    }
  }

  return (
    <>
      <Header />

      <section className="page-section">
        <div className="section-heading">
          <div>
            <p className="eyebrow">YOUR ACTIVITY</p>
            <h2>My Reservations</h2>
            <p>Track your project kits and their current status.</p>
          </div>

          <span className="result-count">
            {reservations.length}{' '}
            {reservations.length === 1 ? 'reservation' : 'reservations'}
          </span>
        </div>

        {loading ? (
          <p>Loading your reservations...</p>
        ) : error ? (
          <div className="reservation-message">
            <p>{error}</p>
            <button type="button" onClick={fetchReservations}>
              Try again
            </button>
          </div>
        ) : reservations.length === 0 ? (
          <div className="reservation-message">
            <h3>No reservations yet</h3>
            <p>Explore the project kits to get started.</p>
            <a className="primary-button" href="/kits">
              Explore project kits →
            </a>
          </div>
        ) : (
          <div className="reservations-list">
            {reservations.map((reservation) => {
              const id = reservation.reservation_id;
              const isBusy = busyIds.includes(id);
              const isReturning = returningId === id;
              const components = Array.isArray(reservation.components)
                ? reservation.components
                : [];

              return (
                <article className="reservation-card" key={id}>
                  <div className="reservation-card-top">
                    <div>
                      <span className="reservation-id">RES-{id}</span>
                      <h3>{reservation.kit_name}</h3>
                      <p>
                        {reservation.description ||
                          'Project kit reservation'}
                      </p>
                    </div>

                    <span
                      className={`reservation-status ${reservation.status}`}
                    >
                      {reservation.status}
                    </span>
                  </div>

                  <div className="reservation-details">
                    <div>
                      <span>Components</span>
                      <strong>{reservation.component_count}</strong>
                    </div>
                    <div>
                      <span>Reserved on</span>
                      <strong>{formatDate(reservation.reserved_at)}</strong>
                    </div>
                    <div>
                      <span>Due date</span>
                      <strong>{formatDate(reservation.due_at)}</strong>
                    </div>
                  </div>

                  {reservation.status === 'reserved' && (
                    <div className="reservation-actions">
                      <button
                        type="button"
                        className="reservation-action-button"
                        disabled={isBusy}
                        onClick={() => runAction(reservation, 'checkout')}
                      >
                        {isBusy ? 'Processing...' : 'Check Out Kit'}
                      </button>

                      <button
                        type="button"
                        className="reservation-action-button cancel-action"
                        disabled={isBusy}
                        onClick={() => {
                          if (
                            window.confirm(
                              'Are you sure you want to cancel this reservation?'
                            )
                          ) {
                            runAction(reservation, 'cancel');
                          }
                        }}
                      >
                        Cancel Reservation
                      </button>
                    </div>
                  )}

                  {reservation.status === 'borrowed' && (
                    <div className="reservation-actions">
                      <button
                        type="button"
                        className="reservation-action-button"
                        disabled={isBusy}
                        onClick={() => {
                          setReturningId(isReturning ? null : id);
                          setActionErrors((previous) => ({
                            ...previous,
                            [id]: '',
                          }));
                        }}
                      >
                        {isReturning ? 'Close Return Form' : 'Return Kit'}
                      </button>
                    </div>
                  )}

                  {isReturning && reservation.status === 'borrowed' && (
                    <div className="return-form">
                      <h4>Confirm component return</h4>
                      <p>
                        Mark each component as returned or missing before
                        submitting.
                      </p>

                      {components.length === 0 ? (
                        <p>
                          Component details are unavailable. Please refresh
                          the page before continuing.
                        </p>
                      ) : (
                        components.map((component) => (
                          <div className="return-component" key={component.id}>
                            <strong>{component.name}</strong>

                            <div className="return-choice-group">
                              <label>
                                <input
                                  type="radio"
                                  name={`component-${id}-${component.id}`}
                                  checked={
                                    (componentChoices[id] || {})[
                                      component.id
                                    ] !== 'missing'
                                  }
                                  onChange={() =>
                                    updateComponentChoice(
                                      id,
                                      component.id,
                                      'returned'
                                    )
                                  }
                                />
                                Returned
                              </label>

                              <label>
                                <input
                                  type="radio"
                                  name={`component-${id}-${component.id}`}
                                  checked={
                                    (componentChoices[id] || {})[
                                      component.id
                                    ] === 'missing'
                                  }
                                  onChange={() =>
                                    updateComponentChoice(
                                      id,
                                      component.id,
                                      'missing'
                                    )
                                  }
                                />
                                Missing
                              </label>
                            </div>
                          </div>
                        ))
                      )}

                      <button
                        type="button"
                        className="reservation-action-button"
                        disabled={isBusy || components.length === 0}
                        onClick={() => runAction(reservation, 'return')}
                      >
                        {isBusy ? 'Submitting...' : 'Confirm Return'}
                      </button>
                    </div>
                  )}

                  {actionMessages[id] && (
                    <p className="reservation-feedback feedback-success" role="status">
                      {actionMessages[id]}
                    </p>
                  )}

                  {actionErrors[id] && (
                    <p className="reservation-feedback feedback-error" role="alert">
                      {actionErrors[id]}
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}

export default Reservations;
