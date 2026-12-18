// Helpers for acting on a PaymentRequest through a virtual payment handler,
// in place of the user. Requires testdriver.js?feature=bidi and
// testdriver-vendor.js.

// A URL-based payment method identifier on the test's own origin.
const virtualPaymentMethod =
    `${location.origin}/payment-request/virtual-payment-method`;

// The request_shown and request_updated events since
// setUpVirtualPaymentHandler(): how many arrived, the ones that
// nextPaymentRequestEvent() has not returned yet, and the callbacks waiting
// for the next one.
let paymentRequestEvents;

// Registers a virtual payment handler for virtualPaymentMethod until the test
// ends, and subscribes to its events. Call it before constructing the
// PaymentRequest. A request that the test leaves showing is aborted, so that
// later tests can show theirs.
async function setUpVirtualPaymentHandler(t) {
  const payment_request = test_driver.bidi.payment_request;
  const events = {
    count: 0,
    queues: { shown: [], updated: [] },
    waiters: [],
  };
  paymentRequestEvents = events;
  const record = name => event => {
    events.count++;
    events.queues[name].push(event);
    events.waiters.splice(0).forEach(resolve => resolve());
  };
  const removeListeners = [
    payment_request.request_shown.on(record("shown")),
    payment_request.request_updated.on(record("updated")),
  ];
  const unsubscribes = [
    await payment_request.request_shown.subscribe(),
    await payment_request.request_updated.subscribe(),
  ];
  await payment_request.set_virtual_payment_handler(
      { paymentMethod: virtualPaymentMethod });
  t.add_cleanup(async () => {
    removeListeners.forEach(remove => remove());
    await payment_request.handle_request({ accept: false }).catch(() => {});
    await payment_request.set_virtual_payment_handler({ paymentMethod: null });
    for (const unsubscribe of unsubscribes) {
      await unsubscribe();
    }
  });
}

// Resolves once more than `count` events have arrived.
async function paymentRequestEventAfter(count) {
  while (paymentRequestEvents.count <= count) {
    await new Promise(resolve => paymentRequestEvents.waiters.push(resolve));
  }
}

// Resolves with the parameters of the oldest `name` event, "shown" or
// "updated", that this has not returned yet, waiting for one if needed.
// Rejects if `showPromise` settles first, with show()'s rejection if any.
async function nextPaymentRequestEvent(name, showPromise) {
  const queue = paymentRequestEvents.queues[name];
  let settled = false;
  const settledPromise = showPromise.then(() => settled = true,
                                          () => settled = true);
  while (!queue.length) {
    if (settled) {
      await showPromise;
      throw new Error(`show() settled before a ${name} event`);
    }
    await Promise.race([
      paymentRequestEventAfter(paymentRequestEvents.count),
      settledPromise,
    ]);
  }
  return queue.shift();
}

// Calls request.show() with user activation. Resolves with [showPromise]:
// show()'s promise is wrapped so that awaiting this does not also wait for
// show(), which settles only after the handler responds.
function showWithActivation(request) {
  return test_driver.bless("show payment request", () => [request.show()]);
}

// Runs `action`, a call to one of the test_driver.bidi.payment_request
// commands. While it fails with "no such alert", the request has not reached
// the handler yet or the page's update is pending, so it runs again after the
// next request_shown or request_updated event, until `showPromise` settles.
// A pending update can also end without an event, when the page's listener
// does not call updateWith(), so it also runs again after 100 ms.
async function whenShowing(t, showPromise, action) {
  let settled = false;
  const settledPromise = showPromise.then(() => settled = true,
                                          () => settled = true);
  for (;;) {
    const count = paymentRequestEvents.count;
    try {
      return await action();
    } catch (e) {
      if (!String(e).includes("no such alert")) {
        throw e;
      }
      if (settled) {
        // Rethrows show()'s rejection, if any.
        await showPromise;
        throw e;
      }
    }
    await Promise.race([
      paymentRequestEventAfter(count),
      settledPromise,
      new Promise(resolve => t.step_timeout(resolve, 100)),
    ]);
  }
}
