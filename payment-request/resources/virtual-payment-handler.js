// Helpers for acting on a PaymentRequest through a virtual payment handler,
// in place of the user. Requires testdriver.js and testdriver-vendor.js.

// A URL-based payment method identifier on the test's own origin.
const virtualPaymentMethod =
    `${location.origin}/payment-request/virtual-payment-method`;

// Registers a virtual payment handler for virtualPaymentMethod until the test
// ends. Call it before constructing the PaymentRequest. A request that the
// test leaves showing is aborted, so that later tests can show theirs.
async function setUpVirtualPaymentHandler(t) {
  await test_driver.set_virtual_payment_handler(virtualPaymentMethod);
  t.add_cleanup(async () => {
    await test_driver.abort_payment_request().catch(() => {});
    await test_driver.clear_virtual_payment_handler(virtualPaymentMethod);
  });
}

// Calls request.show() with user activation. Resolves with [showPromise]:
// show()'s promise is wrapped so that awaiting this does not also wait for
// show(), which settles only after the handler responds.
function showWithActivation(request) {
  return test_driver.bless("show payment request", () => [request.show()]);
}

// Runs `action`, a call to one of the payment request test_driver methods.
// While it fails with "no such alert", the request has not reached the
// handler yet or the page's update is pending, so it is retried until
// `showPromise` settles.
async function whenShowing(t, showPromise, action) {
  let settled = false;
  showPromise.then(() => settled = true, () => settled = true);
  for (;;) {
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
    await new Promise(resolve => t.step_timeout(resolve, 10));
  }
}
