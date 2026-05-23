/**
 * @NScriptType Suitelet
 * @NApiVersion 2.1
 */

/**
 * @description This Suitelet creates a customer statement PDF
 * @author Muhammad Hammad
 * @since 25th-January-2026
 */


// create the form:
const createForm = (serverWidget) => {
  const form = serverWidget.createForm({
    title: "Customer Statement PDF Generator",
  });

  const customerSelectField = form.addField({
    id: "custpage_customer_id",
    type: serverWidget.FieldType.SELECT,
    label: "Customer",
    source: "customer",
  });

  const columns = [
    {
      label: "Invoice Number",
      type: serverWidget.FieldType.TEXT,
      id: "custpage_invoice_number",
      sqlqueryLabel: "invoice_number",
    },
    {
      label: "Invoice Date",
      type: serverWidget.FieldType.DATE,
      id: "custpage_invoice_date",
      sqlqueryLabel: "invoice_date",
    },
    {

      label: "Unit Number",
      type: serverWidget.FieldType.TEXT,
      id: "custpage_unit_number",
      sqlqueryLabel: "unit_number",
    },
    {
     label: "Project Name",
     type: serverWidget.FieldType.TEXT,
     id: "custpage_project_name",
     sqlqueryLabel: "project_name",
    },
    {
      label: "Print PDF",
      type: serverWidget.FieldType.TEXT,
      id: "custpage_print_pdf",
      // sqlqueryLabel: "print_pdf",
    }
  ];

  const sublistForResult = form.addSublist({
    id: "custpage_invoices_sublist",
    label: "Invoices",
    type: serverWidget.SublistType.LIST,
  });

  columns.forEach((column) => {
    sublistForResult.addField({
      id: column.id,
      type: column.type,
      label: column.label,
    });
  });


  form.addSubmitButton({
    label: "Run",
  });

  return {
    form,
    customerSelectField,
    sublistForResult,
  };
};


const convertToLink = (url, recordId, invoiceNumber) => {
  const linkToInvoice =  url.resolveRecord({
    recordType: "invoice",
    recordId: recordId,
    isEditMode: false,
  });

  return `<a href="${linkToInvoice}" target="_blank">${invoiceNumber}</a>`
}

const getLinkToPrintPDF = (url, invoiceId) => {
  const scriptLink =  url.resolveScript({
    scriptId: 978,
    deploymentId: 1,
    params: {
      invoiceid: invoiceId,
    }
  })

  return `<a href="${scriptLink}" target="_blank">Print PDF</a>`
}

const populateSublistWithData = (url, sublist, data) => {
  data.forEach((record, index) => {
    sublist.setSublistValue({
      id: "custpage_invoice_number",
      line: index,
      value: convertToLink(url, record.invoice_id, record.invoice_number),
    });
    sublist.setSublistValue({
      id: "custpage_invoice_date",
      line: index,
      value: record.invoice_date,
    });
     sublist.setSublistValue({
      id: "custpage_unit_number",
      line: index,
      value: record.unit_number,
    });
    sublist.setSublistValue({
      id: "custpage_project_name",
      line: index,
      value: record.project_name,
    });
    sublist.setSublistValue({
      id: "custpage_print_pdf",
      line: index,
      value: getLinkToPrintPDF(url, record.invoice_id),
    })
    
  });
};

// query number one: to retrieve the invoices associated with a customer:
const retrieveInvoicesOfCustomer = (query, customerId) => {
  const invoiceQuery = `SELECT
                        T.tranid as invoice_number,
                        T.trandate as invoice_date,
                        T.id as invoice_id,
                        BUILTIN.DF(T.custbody1) as project_name,
                        BUILTIN.DF(T.custbody_pci_sale_item) as unit_number
                        FROM TRANSACTION T
                        WHERE T.entity = ${customerId}
                        AND T.type = 'CustInvc'
                        ORDER BY T.trandate`;

  const invoiceQueryResults = query.runSuiteQL({
    query: invoiceQuery,
  });

  return invoiceQueryResults.asMappedResults();
};

// main function:
const main = (record, render, serverWidget, query, url) => {
  const onRequest = (context) => {
    const { form, customerSelectField, sublistForResult } =
      createForm(serverWidget);

    if (context.request.method === "GET") {
      const dataFromTheInvoiceQuery = retrieveInvoicesOfCustomer(query, 9018);
      customerSelectField.defaultValue = 9018;
      populateSublistWithData(url, sublistForResult, dataFromTheInvoiceQuery);
    }
    else {
        const customerId = context.request.parameters.custpage_customer_id;
        customerSelectField.defaultValue = customerId;

        const dataFromTheInvoiceQuery = retrieveInvoicesOfCustomer(query, customerId);
        populateSublistWithData(url, sublistForResult, dataFromTheInvoiceQuery);
    }

    context.response.writePage(form);
  };

  return {
    onRequest: onRequest,
  };
};

// the main entry point:
define(["N/record", "N/render", "N/ui/serverWidget", "N/query", "N/url"], main);
