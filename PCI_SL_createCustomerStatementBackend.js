/**
 * @NScriptType Suitelet
 * @NApiVersion 2.1
 */

/**
 * @author Muhammad Hammad
 * @since 25th-January-2026
 *
 */


const getTheCustomerInstallments = (query, invoiceId) => {
  const customerInstallmentQuery = `SELECT
  installments.seqnum as installment_number,
  invoice.tranid as invoice_num,
  invoice.trandate as invoice_date,
  installments.duedate as installment_date,
  installments.amount as original_installment_amount,
  installments.amountdue as remaining_installment_amount,
  installments.status as installment_status
FROM
  Transaction invoice
INNER JOIN InvoiceInstallment installments
  ON invoice.id = installments.invoice
WHERE
  invoice.id = ${invoiceId}
  AND invoice.type = 'CustInvc'`;

  const installmentResults = query.runSuiteQL({
    query: customerInstallmentQuery,
  });

  return installmentResults.asMappedResults();
};


const getThePayment = (query, record, invoiceId) => {
  const paymentQuery = `SELECT
NT.id,
NT.trandate,
NT.tranid,
NT.type,
NVL(NT.custbody39, ' ') as payment_method,
NVL(NT.custbody11, ' ') as payment_instrument_no,
REGEXP_REPLACE(BUILTIN.DF(NT.status), '^.*:', '') as payment_status,
CASE WHEN NT.type = 'CustPymt' THEN NT.foreigntotal ELSE ABS(NTL.foreignamount) END as payment_amount
FROM
NextTransactionLineLink NTLL 
INNER JOIN Transaction NT
ON ( NT.id = NTLL.nextdoc)
INNER JOIN TransactionLine NTL
ON (NTL.Transaction = NT.id)
WHERE
NTLL.previousdoc = ${invoiceId}
AND (
        NT.type <> 'Journal'
        OR NTL.entity = (SELECT T.entity FROM Transaction T WHERE T.id =  ${invoiceId})
    )
AND (
        NT.type <> 'CustPymt'
        OR NTL.mainline = 'T'
    )
ORDER BY
NT.trandate`;

  const paymentQueryResults = query.runSuiteQL({
    query: paymentQuery,
  });

  var resultFromQuery = paymentQueryResults.asMappedResults();
  

  if (resultFromQuery.length > 0) {
    resultFromQuery.forEach((row) => {
      
      if (row.type != "CustPymt") return;

      var loadedRecord = record.load({
        type: record.Type.CUSTOMER_PAYMENT,
        id: row.id,
      });

      var lineCount = loadedRecord.getLineCount({ sublistId: "apply" });

      var installmentNumbers = [];
      for (var i = 0; i < lineCount; i++) {


        var apply = loadedRecord.getSublistValue({
          sublistId: "apply",
          fieldId: "apply",
          line: i,
        });

        var invoiceInternalID = loadedRecord.getSublistValue({
          sublistId: "apply",
          fieldId: "internalid",
          line: i,
        });

        var installmentRefNo = loadedRecord.getSublistValue({
          sublistId: "apply",
          fieldId: "installmentnumber",
          line: i,
        });
        if (apply && invoiceInternalID == invoiceId) installmentNumbers.push(installmentRefNo);
      }

  
      row.installment_numbers = installmentNumbers;
    });
  }

  log.debug(
    "Payment Query Results after adding installment numbers",
    JSON.stringify(resultFromQuery, null, 2),
  );

  return resultFromQuery;
};

const createForm = (serverWidget) => {
  const form = serverWidget.createForm({
    title: "Customer Statement",
  });

  const htmlFieldForDisplayingJson = form.addField({
    id: "custpage_html_field_for_displaying_json",
    label: "Data",
    type: serverWidget.FieldType.INLINEHTML,
  });

  return {
    form,
    htmlFieldForDisplayingJson,
  };
};

const cleanObject = (obj) => {
  if (obj === null || obj === undefined) return obj;

  
  if (Array.isArray(obj)) {
    return obj.map((item) => cleanObject(item));
  }

  
  if (typeof obj === "object") {
    const cleanedObj = {};
    for (const key in obj) {
      if (obj.hasOwnProperty(key)) {
        cleanedObj[key] = cleanObject(obj[key]);
      }
    }
    return cleanedObj;
  }

  
  if (typeof obj === "string") {
    return obj
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F]/g, "") 
      .replace(/&/g, "&amp;") 
      .replace(/</g, "&lt;") 
      .replace(/>/g, "&gt;"); 
  }

  
  return obj;
};

const formatCurrency = (amount) => {
  if (!amount && amount !== 0) return "0.00";

  
  const num = parseFloat(amount);
  return num.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
};


function prepareTheDataForPDFTemplate(customerInstallments, paymentDetails, possessionInstallmentNum, log) {
    var preparedData = [];
    var regularInstallmentCounter = 1;

    

    if (paymentDetails) {
        
        paymentDetails.forEach(function(p) {
            p.current_balance = parseFloat(p.payment_amount || 0);
        });

        
        
        paymentDetails.sort(function(a, b) {
            
            var dateA = new Date(a.trandate);
            var dateB = new Date(b.trandate);

            
            if (dateA < dateB) return -1;
            if (dateA > dateB) return 1;

            
            
            if (a.type === 'CustPymt' && b.type !== 'CustPymt') return -1; 
            if (a.type !== 'CustPymt' && b.type === 'CustPymt') return 1;

            return 0; 
        });
    }

    
    if (!paymentDetails || paymentDetails.length === 0) {
        return customerInstallments.map((inst) => {
            const installmentNum = Number(inst.installment_number);
            let paymentType = '';

            if ((installmentNum - 1) === 0) {
                paymentType = 'Down Payment';
            } else if ((installmentNum - 1) === possessionInstallmentNum) {
                paymentType = 'Possession';
            } else {
                paymentType = 'Inst ' + regularInstallmentCounter;
                regularInstallmentCounter++;
            }

            return {
                installment_number: installmentNum,
                payment_type: paymentType,
                installment_date: inst.installment_date,
                original_installment_amount: parseFloat(inst.original_installment_amount || 0),
                original_installment_amount_formatted: formatCurrency(inst.original_installment_amount),
                remaining_installment_amount: parseFloat(inst.remaining_installment_amount || 0),
                remaining_installment_amount_formatted: formatCurrency(inst.remaining_installment_amount),
                installment_status: inst.installment_status,
                payments: []
            };
        });
    }

    
    for (let i = 0; i < customerInstallments.length; i++) {
        const installment = customerInstallments[i];
        const installmentNum = Number(installment.installment_number);

        
        let paymentType = '';
        if ((installmentNum - 1) === 0) {
            paymentType = 'DOWN PAYMENT';
        } else if ((installmentNum - 1) === possessionInstallmentNum) {
            paymentType = 'POSSESSION';
        } else {
            paymentType = 'Inst ' + regularInstallmentCounter;
            regularInstallmentCounter++;
        }

        const dataToPush = {
            installment_number: installmentNum,
            payment_type: paymentType,
            installment_date: installment.installment_date,
            original_installment_amount: parseFloat(installment.original_installment_amount || 0),
            original_installment_amount_formatted: formatCurrency(installment.original_installment_amount),
            remaining_installment_amount: parseFloat(installment.remaining_installment_amount || 0),
            remaining_installment_amount_formatted: formatCurrency(installment.remaining_installment_amount),
            installment_status: installment.installment_status,
            payments: []
        };

        let amountNeededForThisInstallment = parseFloat(installment.original_installment_amount || 0);

        
        
        for (let j = 0; j < paymentDetails.length; j++) {
            let pymt = paymentDetails[j];

            
            if (pymt.current_balance <= 0) continue;

            
            if (amountNeededForThisInstallment <= 0) break;

            
            let shouldApply = false;

            
            if (pymt.installment_numbers && pymt.installment_numbers.length > 0) {
                
                if (pymt.installment_numbers.some(num => num == installmentNum)) {
                    shouldApply = true;
                }
            } 
            
            else if (!pymt.installment_numbers || pymt.installment_numbers.length === 0) {
                shouldApply = true;
            }

            if (shouldApply) {
                
                let amountToApply = Math.min(amountNeededForThisInstallment, pymt.current_balance);

                dataToPush.payments.push({
                    trandate: pymt.trandate,
                    tranid: pymt.tranid,
                    type: pymt.type,
                    payment_status: pymt.payment_status,
                    payment_method: pymt.payment_method,
                    payment_instrument_no: pymt.payment_instrument_no,
                    payment_amount: amountToApply,
                    payment_amount_formatted: formatCurrency(amountToApply)
                });

                
                amountNeededForThisInstallment -= amountToApply;
                pymt.current_balance -= amountToApply;

                
                amountNeededForThisInstallment = Math.round(amountNeededForThisInstallment * 100) / 100;
                pymt.current_balance = Math.round(pymt.current_balance * 100) / 100;
            }
        }

        preparedData.push(dataToPush);
    }

    return preparedData;
}


const main = (serverWidget, query, log, render, record) => {
  const onRequest = (context) => {
    const { form, htmlFieldForDisplayingJson } = createForm(serverWidget);

    if (context.request.method === "GET") {
      const invoiceId = context.request.parameters.invoiceid;

      
      const invoiceRecord = record.load({
        type: record.Type.INVOICE,
        id: invoiceId,
      });

      
      const possessionInstallmentNum = invoiceRecord.getValue({
        fieldId: "memo",
      });

      log.debug(
        "Possession Installment Number (from memo)",
        possessionInstallmentNum,
      );

      
      const customerInstallments = getTheCustomerInstallments(query, invoiceId);
      const paymentDetails = getThePayment(query, invoiceId);

      log.debug("Customer Installments", JSON.stringify(customerInstallments));
      log.debug("Payment Details", JSON.stringify(paymentDetails));

      
        const dataForPDFTemplate = prepareTheDataForPDFTemplate(
          customerInstallments,
          paymentDetails,
          Number(possessionInstallmentNum),
          log
        );

      log.debug(
        "Prepared Data (before clean)",
        JSON.stringify(dataForPDFTemplate),
      );

      var cleanedData = cleanObject(dataForPDFTemplate);

      log.debug("Prepared Data (after clean)", JSON.stringify(cleanedData));

        var pdfFile = renderPDFTemplate(render, record, invoiceId, cleanedData, log);
    }

    context.response.writeFile(pdfFile, true);
  };

  return {
    onRequest,
  };
};

define(["N/ui/serverWidget", "N/query", "N/log", "N/render", "N/record"], main);
