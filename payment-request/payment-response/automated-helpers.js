// Automated version of helpers.js: the virtual payment handler in
// ../resources/virtual-payment-handler.js accepts in place of the user.

/**
 * Creates a payment request, shows it, and accepts it with `acceptParams`.
 * If the request asks for shipping, the shipping address is changed to
 * `shippingAddress` first, and the page updates with the same details.
 *
 * @param {Test} t
 * @param {PaymentOptions?} options
 * @param {String?} id
 * @param {Object} acceptParams The params of
 *     test_driver.bidi.payment_request.handle_request(), other than accept.
 * @param {Object?} shippingAddress The shippingAddress of
 *     test_driver.bidi.payment_request.change_shipping_address().
 */
async function getAcceptedPaymentRequestResponse(t, options, id, acceptParams,
                                                 shippingAddress) {
  await setUpVirtualPaymentHandler(t);
  const methods = [{ supportedMethods: virtualPaymentMethod }];
  const details = {
    id,
    total: {
      label: "Total due",
      amount: { currency: "USD", value: "1.0" },
    },
    shippingOptions: [
      {
        id: "fail1",
        label: "Fail option 1",
        amount: { currency: "USD", value: "5.00" },
        selected: false,
      },
      {
        id: "pass",
        label: "Pass option",
        amount: { currency: "USD", value: "5.00" },
        selected: true,
      },
      {
        id: "fail2",
        label: "Fail option 2",
        amount: { currency: "USD", value: "5.00" },
        selected: false,
      },
    ],
  };
  const request = new PaymentRequest(methods, details, options);
  const addressChanged = new Promise(resolve => {
    request.onshippingaddresschange = ev => {
      ev.updateWith(details);
      resolve();
    };
  });
  request.onshippingoptionchange = ev => ev.updateWith(details);
  const [showPromise] = await showWithActivation(request);
  if (options && options.requestShipping) {
    await whenShowing(t, showPromise,
                      () => test_driver.bidi.payment_request.change_shipping_address({ shippingAddress }));
    await addressChanged;
  }
  await whenShowing(t, showPromise,
                    () => test_driver.bidi.payment_request.handle_request({ accept: true, ...acceptParams }));
  const response = await showPromise;
  return { request, response };
}

/**
 * Automated version of helpers.js's runManualTest().
 *
 * @param {Test} t
 * @param {PaymentOptions?} options
 * @param {Object} expected What property values are expected to pass the test.
 * @param {Object} acceptParams The params of
 *     test_driver.bidi.payment_request.handle_request(), other than accept.
 * @param {String?} id And id for the request/response pair.
 */
async function runAutomatedTest(t, options, expected = {}, acceptParams = {},
                                id = undefined) {
  const { request, response } =
      await getAcceptedPaymentRequestResponse(t, options, id, acceptParams);
  await response.complete();
  assert_idl_attribute(
    response,
    "requestId",
    "Expected requestId to be an IDL attribute."
  );
  assert_equals(response.requestId, request.id, `Expected ids to match`);
  for (const [attribute, value] of Object.entries(expected)) {
    assert_idl_attribute(
      response,
      attribute,
      `Expected ${attribute} to be an IDL attribute.`
    );
    assert_equals(
      response[attribute],
      value,
      `Expected response ${attribute} attribute to be ${value}`
    );
  }
  assert_idl_attribute(response, "details");
  assert_equals(typeof response.details, "object", "Expected an object");
  // Testing that this does not throw:
  response.toJSON();
  if (options && options.requestShipping) {
    assert_equals(
      response.shippingOption,
      "pass",
      "request.shippingOption must be 'pass'"
    );
  } else {
    assert_equals(
      request.shippingOption,
      null,
      "If requestShipping is falsy, request.shippingOption must be null"
    );
    assert_equals(
      response.shippingOption,
      null,
      "request.shippingOption must be null"
    );
  }
}
