import { api } from '../services/api.js'
import { statusLabel } from './formatters.js'

const fieldLabel = (field) => ({
  currentHasOrdersOrSales: 'Current data available',
  previousHasOrdersOrSales: 'Previous data available',
}[field] || statusLabel(field.replace(/(?:Paise|Percent)$/, '').replace(/([a-z])([A-Z])/g, '$1_$2')))
const csvResource = (id) => '/reports/' + encodeURIComponent(id) + '/csv'

export async function downloadReportCsv(report, signal, table) {
  const { data } = await api.get(csvResource(report.id), { params: { table }, responseType: 'blob', signal })
  signal?.throwIfAborted()
  const url = URL.createObjectURL(data)
  const link = document.createElement('a')
  link.href = url
  link.download = report.reportNumber + (table && table !== 'all' ? '-' + table : '') + '.csv'
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 2500)
}

function printable(field, value, row = {}) {
  if (value == null) return 'Unavailable'
  if (field.endsWith('HasOrdersOrSales')) return value ? 'Yes' : 'No'
  if (typeof value === 'number' && (field.endsWith('Paise') || ['current','previous','change'].includes(field) && row.metric?.endsWith('Paise'))) {
    return 'INR ' + (value / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })
  }
  if (typeof value === 'number' && field === 'change' && row.changeUnit === 'percentagePoints') return value.toFixed(2) + ' pp'
  if (typeof value === 'number' && (/Percent$/.test(field) || field === 'percentageChange' || ['current', 'previous'].includes(field) && row.metric === 'failureRatePercent')) return value.toFixed(2) + '%'
  if (Array.isArray(value)) return value.join(', ')
  if (typeof value === 'object') return Object.keys(value).filter((key) => value[key]).map(fieldLabel).join(', ')
  if (['metric','segment','failureCode','paymentMethod','stockStatus'].includes(field)) return fieldLabel(value)
  return String(value)
}

export async function downloadReportPdf(report, signal) {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  signal?.throwIfAborted()
  const document = new jsPDF({ unit: 'pt', format: 'a4' })
  const pageWidth = document.internal.pageSize.getWidth()
  document.setFont('helvetica', 'bold')
  document.setFontSize(18)
  document.text('IntentFlow OS', 40, 42)
  document.setFontSize(13)
  document.text(report.title || 'Business Report', 40, 68)
  document.setFont('helvetica', 'normal')
  document.setFontSize(9)
  document.text(`Report number: ${report.reportNumber}`, 40, 88)
  document.text(`Generated: ${new Date(report.generatedAt).toLocaleString('en-IN')}`, 40, 102)
  document.text('Synthetic demonstration dataset', 40, 116)

  const summary = report.summary || {}
  const rows = []
  if (Array.isArray(summary.tables)) {
    const displayDate = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: summary.range.timezone })
    rows.push(['Reporting period', summary.range.label + ' (' + summary.range.timezone + ')'],
      ['Covered dates', displayDate.format(new Date(summary.range.start)) + ' to ' + displayDate.format(new Date(Date.parse(summary.range.end) - 1))],
      ['Analytical snapshot', new Date(summary.analyticalSnapshotAt).toLocaleString('en-IN', { timeZone: summary.range.timezone })],
      ['Source', fieldLabel(summary.provenance.mode)])
    for (const [key, value] of Object.entries(summary.metrics)) rows.push([fieldLabel(key), printable(key, value)])
  } else if (report.reportType === 'sales') {
    rows.push(['Delivered and paid sales', `INR ${((summary.sales?.realizedSalesPaise || 0) / 100).toLocaleString('en-IN')}`])
    rows.push(['Delivered and paid orders', String(summary.sales?.deliveredPaidOrderCount || 0)])
    rows.push(['Average delivered and paid value', `INR ${((summary.sales?.averageDeliveredPaidOrderValuePaise || 0) / 100).toLocaleString('en-IN')}`])
  } else if (report.reportType === 'failed_orders') {
    rows.push(['Total matching orders', String(summary.totalMatchingOrders || 0)])
    rows.push(['Failed orders', String(summary.failedOrderCount || 0)])
    rows.push(['Failed-order rate', summary.failedOrderRatePercent == null ? 'Unavailable' : `${summary.failedOrderRatePercent.toFixed(1)}%`])
    rows.push(['Attempted order value', `INR ${((summary.attemptedOrderValuePaise || 0) / 100).toLocaleString('en-IN')}`])
  } else if (report.reportType === 'inventory' || report.reportType === 'low_stock') {
    rows.push(['Active products', String(summary.activeProductCount || 0)])
    rows.push(['Healthy stock', String(summary.healthyStockCount || 0)])
    rows.push(['Low stock', String(summary.lowStockCount || 0)])
    rows.push(['Out of stock', String(summary.outOfStockCount || 0)])
  } else if (report.reportType === 'product_comparison') {
    for (const product of summary.products || []) rows.push([product.name, `${product.sku} | INR ${(product.pricePaise / 100).toLocaleString('en-IN')} | Stock ${product.stock} | ${product.stockClassification}`])
  } else if (report.reportType === 'customer_activity') {
    const money = (amount) => amount == null ? 'Unavailable' : 'INR ' + (amount / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })
    const day = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: summary.range?.timezone || 'Asia/Kolkata' })
    const period = summary.range?.preset === 'all_time' ? 'All time' :
      [summary.range?.label, summary.range?.start && day.format(new Date(summary.range.start)),
        summary.range?.end && day.format(new Date(Date.parse(summary.range.end) - 1))].filter(Boolean).join(' · ')
    rows.push(
      ['Customer', [summary.customer?.name, summary.customer?.customerCode].filter(Boolean).join(' · ')],
      ['Period', period],
      ['Order attempts', String(summary.totalOrders ?? 0)], ['Delivered', String(summary.deliveredOrders ?? 0)],
      ['Failed', String(summary.failedOrders ?? 0)], ['Cancelled', String(summary.cancelledOrders ?? 0)],
      ['Attempted order value', money(summary.attemptedValuePaise)], ['Realized sales', money(summary.realizedSalesPaise)],
      ['Average realized order value', money(summary.averageRealizedOrderValuePaise)],
    )
    for (const [status, count] of Object.entries(summary.statusDistribution || {})) rows.push(['Status · ' + status, String(count)])
    for (const product of summary.topProducts || []) rows.push(['Purchased · ' + product.name, product.quantity + ' units'])
  }

  autoTable(document, {
    startY: 138,
    head: [['Metric', 'Value']],
    body: rows,
    styles: { fontSize: 9, cellPadding: 6 },
    headStyles: { fillColor: [79, 70, 229] },
    margin: { left: 40, right: 40 },
  })

  if (Array.isArray(summary.tables)) {
    const hidden = new Set(['orderId', 'productId', 'customerId', 'changeUnit'])
    for (const table of summary.tables) {
      const keys = [...new Set(table.rows.flatMap((row) => Object.keys(row)))].filter((key) => !hidden.has(key))
      const cols = keys.length > 6 ? keys.slice(1) : keys
      const groups = keys.length > 6 ? Array.from({ length: Math.ceil(cols.length / 5) }, (_, index) => [
        keys[0], ...cols.slice(index * 5, index * 5 + 5),
      ]) : [keys]
      for (const fields of groups) {
        let y = document.lastAutoTable.finalY + 24
        if (y > document.internal.pageSize.getHeight() - 105) { document.addPage(); y = 54 }
        document.setFontSize(11)
        document.text(fieldLabel(table.key) + ' - ' + table.rows.length + ' of ' + table.total, 40, y)
        autoTable(document, {
          startY: y + 8, showHead: 'everyPage', rowPageBreak: 'avoid', margin: { top: 44, bottom: 45, left: 40, right: 40 },
          head: [fields.length ? fields.map(fieldLabel) : ['Results']],
          body: table.rows.length ? table.rows.map((row) => fields.map((field) => printable(field, row[field], row))) : [['No matching records']],
          styles: { fontSize: 8, overflow: 'linebreak', cellPadding: 4 },
          headStyles: { fillColor: [79, 70, 229] },
        })
      }
    }
    autoTable(document, {
      startY: document.lastAutoTable.finalY + 18, head: [['Definitions and limitations']],
      body: summary.limitations.map((item) => [item]), margin: { left: 40, right: 40, bottom: 45 },
      styles: { fontSize: 8, cellPadding: 4 },
    })
  }

  const pageCount = document.getNumberOfPages()
  for (let page = 1; page <= pageCount; page += 1) {
    document.setPage(page)
    document.setFontSize(8)
    document.setTextColor(100)
    document.text(`Page ${page} of ${pageCount}`, pageWidth - 80, document.internal.pageSize.getHeight() - 30)
  }
  document.save(`${report.reportNumber}-${report.reportType}.pdf`)
}
