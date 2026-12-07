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
  if (report.reportType === 'sales') {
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

  const pageCount = document.getNumberOfPages()
  for (let page = 1; page <= pageCount; page += 1) {
    document.setPage(page)
    document.setFontSize(8)
    document.setTextColor(100)
    document.text(`Page ${page} of ${pageCount}`, pageWidth - 80, document.internal.pageSize.getHeight() - 30)
  }
  document.save(`${report.reportNumber}-${report.reportType}.pdf`)
}
