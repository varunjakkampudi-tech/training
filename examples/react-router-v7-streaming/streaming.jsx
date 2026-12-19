import * as React from 'react';
import {Await, createMemoryRouter, RouterProvider, useLoaderData, useRouteError} from 'react-router';
import {createRoot} from 'react-dom/client';

function getSyntheticReviews(mode, controlled) {
  if (controlled) {
    return new Promise((resolve, reject) => {
      const cleanup = () => {
        window.removeEventListener('react-router-lab:resolve-reviews', onResolve);
        window.removeEventListener('react-router-lab:reject-reviews', onReject);
      };
      const onResolve = () => { cleanup(); resolve([
        {id: 'r-1', author: 'Sam', text: 'Clear examples.'},
        {id: 'r-2', author: 'Lee', text: 'The pending state made sense.'},
      ]); };
      const onReject = () => { cleanup(); reject(new Error('Synthetic reviews service unavailable')); };
      window.addEventListener('react-router-lab:resolve-reviews', onResolve, {once: true});
      window.addEventListener('react-router-lab:reject-reviews', onReject, {once: true});
      window.dispatchEvent(new Event('react-router-lab:reviews-pending'));
    });
  }
  return new Promise((resolve, reject) => {
    setTimeout(() => {
      if (mode === 'reject') {
        reject(new Error('Synthetic reviews service unavailable'));
        return;
      }
      resolve([
        {id: 'r-1', author: 'Sam', text: 'Clear examples.'},
        {id: 'r-2', author: 'Lee', text: 'The pending state made sense.'},
      ]);
    }, 650);
  });
}

function loader() {
  const params = new URLSearchParams(window.location.search);
  const mode = params.get('result');
  return {
    book: {title: 'Promise data in React Router v7'},
    reviews: getSyntheticReviews(mode, params.get('controlled') === '1'),
  };
}

function RouteError() {
  const error = useRouteError();
  return <section aria-labelledby="route-error-title">
    <h1 id="route-error-title">Route could not load</h1>
    <p role="alert">{error?.message || 'Unexpected route error.'}</p>
  </section>;
}

function BookRoute() {
  const {book, reviews} = useLoaderData();
  return <>
    <p><a href="/">React Router 7.18.8 · Data Router promise lab</a></p>
    <h1>{book.title}</h1>
    <p>The critical book record is ready. Reviews are a separate synthetic Promise returned by the route loader.</p>
    <section aria-labelledby="reviews-title">
      <h2 id="reviews-title">Reader reviews</h2>
      <React.Suspense fallback={<p className="status" role="status">Loading reviews…</p>}>
        <Await resolve={reviews} errorElement={<p className="error" role="alert">Could not load reviews. The book record is still available.</p>}>
          {items => <ul className="reviews" aria-label="Loaded reader reviews">
            {items.map(review => <li key={review.id}><b>{review.author}:</b> {review.text}</li>)}
          </ul>}
        </Await>
      </React.Suspense>
    </section>
    <p className="success">The route keeps critical data visible while the non-critical promise settles.</p>
  </>;
}

const router = createMemoryRouter([
  {path: '/', loader, element: <BookRoute />, errorElement: <RouteError />},
], {initialEntries: ['/']});

const rootElement=document.getElementById('root');rootElement.dataset.mounted='true';rootElement.replaceChildren();createRoot(rootElement).render(<RouterProvider router={router} />);
