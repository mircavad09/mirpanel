// Minimal non-secret functions observed in Epoint widget on 2026-11-30.
const googlePayKeepsPagePayment = false;
function resetGooglePayPayment() {
        if (!googlePayKeepsPagePayment) {
            window.payment = {};
        }
    }
async function onGooglePaymentButtonClicked() {

        if(!payment?.id){
            window.payment = await getPayment();
            if (!payment?.id) {
                window.payment = {};
                return;
            }
        }

        $('#submitBin').hide();
        const paymentDataRequest = getGooglePaymentDataRequest();
        paymentDataRequest.transactionInfo = getGoogleTransactionInfo();

        const paymentsClient = getGooglePaymentsClient();
        paymentsClient.loadPaymentData(paymentDataRequest)
            .then(function(paymentData) {
                processPayment(paymentData);
            })
            .catch(function(err) {
                                    window.parent.postMessage({status: 'error', message: 'error happened', originEvent: err}, '*');
                                console.error({err});
                $('#submitBin').show();
                if(err?.name !== 'AbortError') {
                    resetGooglePayPayment();
                }
            });
    }