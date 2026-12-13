// A dedicated worker owns its incoming bytes; transferred buffers can be returned.
self.addEventListener('message', ({data: {values}}) => {
  values[0] += 1;
  self.postMessage({values}, [values.buffer]);
});
