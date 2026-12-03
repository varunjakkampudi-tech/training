(function () {
  'use strict';
  var controls = document.getElementById('lab-controls');
  var output = document.getElementById('lab-output');
  if (!controls || !output) return;

  var title = 'Write the test';
  var changedTitle = 'Ship the feature';
  var key = 'req-1'; // Single actor, board and operation in this exercise.
  var tasks, receipts;

  function reset() {
    tasks = [];
    receipts = new Map();
    output.textContent = 'Ready. Stored tasks: 0.';
  }

  function create(requestKey, taskTitle) {
    var receipt = receipts.get(requestKey);
    if (receipt) {
      return receipt.task.title === taskTitle
        ? { status: 201, task: receipt.task, replayed: true }
        : { status: 409 };
    }
    var task = { id: tasks.length + 1, title: taskTitle };
    tasks.push(task);
    receipts.set(requestKey, { task: task });
    return { status: 201, task: task, replayed: false };
  }

  var actions = {
    lose: function () {
      var result = create(key, title);
      if (result.status === 409) return 'Server rejects a different payload for this key.';
      return 'Client timed out. Server stored task #' + result.task.id + (result.replayed ? ' (existing receipt).' : '.');
    },
    retry: function () {
      if (!receipts.has(key)) return 'Start by creating a task and losing the response.';
      var result = create(key, title);
      return '201 replay: received task #' + result.task.id + ' again.';
    },
    conflict: function () {
      if (!receipts.has(key)) return 'Start by creating a task and losing the response.';
      var result = create(key, changedTitle);
      return result.status + ' Conflict: same key, different payload.';
    }
  };

  reset();
  controls.hidden = false;
  controls.addEventListener('click', function (event) {
    var button = event.target.closest('button[data-lab]');
    if (!button || !controls.contains(button)) return;
    var action = button.dataset.lab;
    if (action === 'reset') { reset(); return; }
    if (!Object.prototype.hasOwnProperty.call(actions, action)) return;
    output.textContent = actions[action]() + '\nStored tasks: ' + tasks.length + '.';
  });
}());
