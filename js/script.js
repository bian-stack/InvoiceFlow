/* InvoiceFlow demo app. Data access is isolated here for a future API backend. */
(function () {
  "use strict";

  const STORAGE_KEY = "invoiceflow-data-v1";
  const INVOICE_API = "api/invoices.php";
  const rupiah = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });
  const dateFormat = new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "short", year: "numeric" });
  const todayISO = () => new Date().toISOString().slice(0, 10);
  const plusDays = (days) => { const date = new Date(); date.setDate(date.getDate() + days); return date.toISOString().slice(0, 10); };
  const escapeHtml = (value) => String(value == null ? "" : value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
  const formatMoney = (value) => rupiah.format(Number(value) || 0);
  const formatDate = (value) => value ? dateFormat.format(new Date(value + "T00:00:00")) : "—";
  const initials = (name) => String(name || "?").trim().split(/\s+/).slice(0, 2).map((part) => part[0] || "").join("").toUpperCase();

  function getSeedData() {
    const customers = [
      { id: "c-1", name: "PT. Kreatif Digital", email: "hello@kreatifdigital.id", phone: "+62 812-3456-7890", address: "Jl. Sudirman No. 21, Jakarta Selatan" },
      { id: "c-2", name: "Nadia Putri", email: "nadia.putri@email.com", phone: "+62 878-1234-5678", address: "Jl. Melati Raya No. 8, Bandung" },
      { id: "c-3", name: "CV. Bumi Sejahtera", email: "finance@bumisejahtera.co.id", phone: "+62 811-2233-4455", address: "Jl. Diponegoro No. 15, Surabaya" },
      { id: "c-4", name: "Andi Pratama", email: "andi.pratama@email.com", phone: "+62 857-8888-2222", address: "Jl. Kenanga No. 4, Yogyakarta" }
    ];
    const products = [
      { id: "p-1", name: "Website Design & Development", description: "Desain dan pengembangan website", price: 8500000 },
      { id: "p-2", name: "Konsultasi Bisnis", description: "Sesi konsultasi bisnis per jam", price: 750000 },
      { id: "p-3", name: "Brand Identity Package", description: "Paket identitas brand", price: 4500000 },
      { id: "p-4", name: "Social Media Management", description: "Pengelolaan media sosial bulanan", price: 3000000 }
    ];
    const invoices = [
      { id: "inv-1004", number: "INV-" + new Date().getFullYear() + "-004", customerId: "c-1", issueDate: plusDays(-2), dueDate: plusDays(12), status: "unpaid", discount: 0, tax: 11, notes: "Terima kasih atas kepercayaan Anda.", items: [{ productId: "p-1", name: products[0].name, qty: 1, price: 8500000 }] },
      { id: "inv-1003", number: "INV-" + new Date().getFullYear() + "-003", customerId: "c-2", issueDate: plusDays(-6), dueDate: plusDays(-1), status: "overdue", discount: 5, tax: 11, notes: "", items: [{ productId: "p-3", name: products[2].name, qty: 1, price: 4500000 }] },
      { id: "inv-1002", number: "INV-" + new Date().getFullYear() + "-002", customerId: "c-3", issueDate: plusDays(-11), dueDate: plusDays(3), status: "paid", discount: 0, tax: 11, notes: "", items: [{ productId: "p-4", name: products[3].name, qty: 1, price: 3000000 }, { productId: "p-2", name: products[1].name, qty: 2, price: 750000 }] },
      { id: "inv-1001", number: "INV-" + new Date().getFullYear() + "-001", customerId: "c-4", issueDate: plusDays(-17), dueDate: plusDays(-3), status: "paid", discount: 500000, tax: 11, notes: "", items: [{ productId: "p-2", name: products[1].name, qty: 4, price: 750000 }] }
    ];
    return {
      customers, products, invoices,
      business: { name: "Ruang Kreatif Studio", email: "halo@ruangkreatif.id", phone: "+62 21 5550 8899", address: "Jl. Kemang Raya No. 12, Jakarta Selatan, Indonesia", logo: "" }
    };
  }

  function loadData() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (!saved) return getSeedData();
      const parsed = JSON.parse(saved);
      const seed = getSeedData();
      return {
        customers: Array.isArray(parsed.customers) ? parsed.customers : seed.customers,
        products: Array.isArray(parsed.products) ? parsed.products : seed.products,
        invoices: Array.isArray(parsed.invoices) ? parsed.invoices : seed.invoices,
        business: Object.assign(seed.business, parsed.business || {})
      };
    } catch (error) {
      console.error("Tidak dapat membaca data InvoiceFlow dari penyimpanan lokal.", error);
      return getSeedData();
    }
  }

  let data = loadData();
  let currentPage = "dashboard";
  let invoiceQuery = "";
  let invoiceFilter = "all";
  let invoicePage = 1;
  let editingInvoiceId = null;
  let editingEntity = null;
  let chartPeriod = "6";
  let invoiceApiEnabled = false;

  function saveData() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      return true;
    } catch (error) {
      console.error("Tidak dapat menyimpan data InvoiceFlow.", error);
      toast("Penyimpanan gagal. Periksa ruang LocalStorage browser.", "error");
      return false;
    }
  }

  async function loadRemoteInvoices() {
    try {
      const response = await fetch(INVOICE_API, { headers: { Accept: "application/json" } });
      if (response.status === 404) return;
      const contentType = response.headers.get("content-type") || "";
      if (!contentType.toLowerCase().includes("application/json")) {
        const body = await response.text();
        if (body.trimStart().startsWith("<?php")) return;
        throw new Error("Server invoice tidak mengirimkan respons JSON.");
      }
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Database invoice tidak dapat dibaca.");
      if (!Array.isArray(result.invoices)) throw new Error("Respons server invoice tidak valid.");
      invoiceApiEnabled = true;
      data.invoices = result.invoices;
      saveData();
      render();
    } catch (error) {
      console.error("Tidak dapat memuat invoice dari API MySQL.", error);
      if (error instanceof SyntaxError || (error && error.message !== "Failed to fetch")) {
        toast("Database invoice tidak dapat diakses. Data lokal tetap tersedia.", "error");
      }
    }
  }

  async function saveRemoteInvoice(invoice) {
    if (!invoiceApiEnabled) return invoice;
    const response = await fetch(INVOICE_API, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(invoice)
    });
    const result = await response.json();
    if (!response.ok || !result.invoice) throw new Error(result.error || "Invoice gagal disimpan ke database.");
    return result.invoice;
  }

  async function deleteRemoteInvoice(id) {
    if (!invoiceApiEnabled) return;
    const response = await fetch(INVOICE_API + "?id=" + encodeURIComponent(id), {
      method: "DELETE",
      headers: { Accept: "application/json" }
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Invoice gagal dihapus dari database.");
  }

  function toast(message, type) {
    const region = document.getElementById("toastRegion");
    const element = document.createElement("div");
    element.className = "toast" + (type === "error" ? " error" : "");
    element.innerHTML = '<span class="toast-mark">' + (type === "error" ? "!" : "✓") + "</span>" + escapeHtml(message);
    region.appendChild(element);
    window.setTimeout(() => element.remove(), 3200);
  }

  function invoiceTotals(invoice) {
    const subtotal = (invoice.items || []).reduce((sum, item) => sum + Number(item.qty || 0) * Number(item.price || 0), 0);
    const discount = Math.min(subtotal, Math.max(0, Number(invoice.discount || 0)));
    const additionalFee = Math.max(0, Number(invoice.additionalFee || 0));
    const taxable = Math.max(0, subtotal - discount) + additionalFee;
    const taxAmount = taxable * Number(invoice.tax || 0) / 100;
    return { subtotal, discount, additionalFee, taxAmount, total: taxable + taxAmount };
  }

  function customerById(id) { return data.customers.find((customer) => customer.id === id) || { name: "Pelanggan dihapus", email: "", phone: "", address: "" }; }
  function invoiceCustomer(invoice) {
    const savedCustomer = customerById(invoice.customerId);
    return {
      name: invoice.customerName || savedCustomer.name,
      email: invoice.customerEmail || savedCustomer.email,
      phone: invoice.customerPhone || savedCustomer.phone,
      address: invoice.customerAddress || savedCustomer.address
    };
  }
  function statusLabel(status) { return ({ paid: "Paid", unpaid: "Unpaid", overdue: "Overdue" })[status] || "Unpaid"; }
  function statusClass(status) { return "status status-" + (["paid", "unpaid", "overdue"].includes(status) ? status : "unpaid"); }

  function getInvoiceStatus(invoice) {
    if (invoice.status === "paid") return "paid";
    return invoice.dueDate < todayISO() ? "overdue" : "unpaid";
  }

  function pageHeading(title, description, actions) {
    return '<div class="page-heading"><div><h1>' + title + '</h1><p>' + description + '</p></div>' + (actions || "") + "</div>";
  }
  function pageAction(label, action, icon) {
    return '<button class="btn" data-action="' + action + '">' + (icon || '<span class="plus">+</span>') + escapeHtml(label) + "</button>";
  }
  function invoiceRows(invoices, includeActions) {
    if (!invoices.length) return '<tr><td colspan="6"><div class="empty-state">Tidak ada invoice yang cocok.</div></td></tr>';
    return invoices.map((invoice) => {
      const customer = invoiceCustomer(invoice);
      const total = invoiceTotals(invoice).total;
      const status = getInvoiceStatus(invoice);
      return '<tr><td><span class="invoice-id">' + escapeHtml(invoice.number) + '</span></td><td><div class="customer-cell"><span class="mini-avatar">' + escapeHtml(initials(customer.name)) + "</span>" + escapeHtml(customer.name) + '</div></td><td>' + formatDate(invoice.issueDate) + '</td><td>' + formatDate(invoice.dueDate) + '</td><td><span class="amount-cell">' + formatMoney(total) + '</span></td><td><span class="' + statusClass(status) + '">' + statusLabel(status) + "</span></td>" + (includeActions ? '<td><div class="row-actions"><button class="row-action" data-action="view-invoice" data-id="' + escapeHtml(invoice.id) + '" title="Lihat detail" aria-label="Lihat detail">↗</button><button class="row-action" data-action="edit-invoice" data-id="' + escapeHtml(invoice.id) + '" title="Edit invoice" aria-label="Edit invoice">✎</button><button class="row-action" data-action="toggle-payment" data-id="' + escapeHtml(invoice.id) + '" title="' + (status === "paid" ? "Tandai belum dibayar" : "Tandai sudah dibayar") + '" aria-label="' + (status === "paid" ? "Tandai belum dibayar" : "Tandai sudah dibayar") + '">' + (status === "paid" ? "◷" : "✓") + '</button><button class="row-action danger" data-action="delete-invoice" data-id="' + escapeHtml(invoice.id) + '" title="Hapus invoice" aria-label="Hapus invoice">×</button></div></td>' : "") + "</tr>";
    }).join("");
  }
  function invoiceTable(invoices, options) {
    const includeActions = !options || options.actions !== false;
    return '<div class="table-wrap"><table><thead><tr><th>Nomor Invoice</th><th>Pelanggan</th><th>Tanggal</th><th>Jatuh Tempo</th><th>Total</th><th>Status</th>' + (includeActions ? "<th>Aksi</th>" : "") + "</tr></thead><tbody>" + invoiceRows(invoices, includeActions) + "</tbody></table></div>";
  }

  function dashboardPage() {
    const total = data.invoices.length;
    const paid = data.invoices.filter((invoice) => getInvoiceStatus(invoice) === "paid");
    const pending = data.invoices.filter((invoice) => getInvoiceStatus(invoice) !== "paid");
    const collected = paid.reduce((sum, invoice) => sum + invoiceTotals(invoice).total, 0);
    const outstanding = pending.reduce((sum, invoice) => sum + invoiceTotals(invoice).total, 0);
    const recent = data.invoices.slice().sort((a, b) => b.issueDate.localeCompare(a.issueDate)).slice(0, 5);
    const latestPaid = paid.slice().sort((a, b) => b.issueDate.localeCompare(a.issueDate)).slice(0, 4);
    return pageHeading("Dashboard", "Pantau performa bisnis dan invoice Anda hari ini.", pageAction("Buat invoice", "new-invoice")) +
      '<div class="stats-grid">' +
      statCard("Total invoice", String(total), "▤", "icon-purple", "Semua invoice yang dibuat") +
      statCard("Pendapatan diterima", formatMoney(collected), "↗", "icon-blue", '<span class="positive">' + paid.length + " invoice</span> telah dibayar") +
      statCard("Invoice dibayar", String(paid.length), "✓", "icon-green", "Pembayaran berhasil diterima") +
      statCard("Belum dibayar", String(pending.length), "◷", "icon-orange", formatMoney(outstanding) + " menunggu pembayaran") +
      '</div><div class="dashboard-grid"><section class="panel"><div class="panel-header"><div><h2 class="panel-title">Ringkasan pendapatan</h2><p class="panel-subtitle">Pendapatan invoice lunas per bulan</p></div><div class="heading-actions"><select class="select-small" id="revenuePeriod" aria-label="Periode grafik"><option value="6"' + selected(chartPeriod, "6") + '>6 bulan</option><option value="12"' + selected(chartPeriod, "12") + '>12 bulan</option></select><div class="chart-legend"><span class="legend-dot"></span>Pendapatan</div></div></div><div class="chart-wrap"><canvas id="revenueChart" aria-label="Grafik pendapatan bulanan"></canvas><div class="chart-tooltip" id="chartTooltip"></div></div></section>' +
      '<section class="panel"><div class="panel-header"><div><h2 class="panel-title">Pembayaran terbaru</h2><p class="panel-subtitle">Invoice yang baru saja dibayar</p></div><button class="row-action" data-page="invoices" title="Lihat semua">↗</button></div><div class="activity-list">' +
      (latestPaid.length ? latestPaid.map((invoice) => { const customer = invoiceCustomer(invoice); return '<div class="activity-item"><div class="activity-mark">✓</div><div class="activity-content"><strong>' + escapeHtml(customer.name) + '</strong><span>' + escapeHtml(invoice.number) + " · " + formatDate(invoice.issueDate) + '</span></div><span class="activity-amount">' + formatMoney(invoiceTotals(invoice).total) + "</span></div>"; }).join("") : '<div class="empty-state">Belum ada pembayaran diterima.</div>') +
      '</div></section></div><section class="table-panel"><div class="table-toolbar"><h2 class="panel-title">Invoice terbaru</h2><button class="btn btn-secondary" data-page="invoices">Lihat semua invoice <span>→</span></button></div>' + invoiceTable(recent) + "</section>";
  }
  function statCard(label, value, icon, iconClass, foot) {
    return '<article class="stat-card"><div class="stat-top"><span>' + label + '</span><span class="stat-icon ' + iconClass + '">' + icon + '</span></div><div class="stat-value">' + value + '</div><div class="stat-foot">' + foot + "</div></article>";
  }

  function invoicesPage() {
    const filtered = data.invoices.filter((invoice) => {
      const customer = invoiceCustomer(invoice);
      const query = invoiceQuery.toLowerCase();
      const matchQuery = !query || [invoice.number, customer.name, customer.email].some((value) => String(value || "").toLowerCase().includes(query));
      const status = getInvoiceStatus(invoice);
      return matchQuery && (invoiceFilter === "all" || status === invoiceFilter);
    }).sort((a, b) => b.issueDate.localeCompare(a.issueDate));
    const pageSize = 8;
    const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
    invoicePage = Math.min(invoicePage, pages);
    const shown = filtered.slice((invoicePage - 1) * pageSize, invoicePage * pageSize);
    return pageHeading("Invoice", "Kelola dan pantau seluruh tagihan bisnis Anda.", pageAction("Buat invoice baru", "new-invoice")) +
      '<section class="table-panel"><div class="table-toolbar"><div><h2 class="panel-title">Semua invoice <span class="toolbar-note">(' + filtered.length + ")</span></h2></div><div class=\"table-actions\"><label class=\"search-box\"><span class=\"search-icon\">⌕</span><input id=\"invoiceSearch\" type=\"search\" placeholder=\"Cari invoice...\" value=\"" + escapeHtml(invoiceQuery) + '" aria-label="Cari invoice"></label><select class="filter-select" id="invoiceFilter" aria-label="Filter status"><option value="all"' + selected(invoiceFilter, "all") + '>Semua status</option><option value="paid"' + selected(invoiceFilter, "paid") + '>Paid</option><option value="unpaid"' + selected(invoiceFilter, "unpaid") + '>Unpaid</option><option value="overdue"' + selected(invoiceFilter, "overdue") + '>Overdue</option></select></div></div>' +
      invoiceTable(shown) + '<div class="pagination"><span>Menampilkan ' + (filtered.length ? (invoicePage - 1) * pageSize + 1 : 0) + "–" + Math.min(invoicePage * pageSize, filtered.length) + " dari " + filtered.length + ' invoice</span><div class="pagination-controls"><button data-action="invoice-prev" ' + (invoicePage <= 1 ? "disabled" : "") + ' aria-label="Halaman sebelumnya">‹</button><button class="page-current">' + invoicePage + '</button><button data-action="invoice-next" ' + (invoicePage >= pages ? "disabled" : "") + ' aria-label="Halaman berikutnya">›</button></div></div></section>';
  }
  function selected(value, expected) { return value === expected ? " selected" : ""; }

  function customersPage() {
    const rows = data.customers.map((customer) => '<tr><td><div class="customer-cell"><span class="mini-avatar">' + escapeHtml(initials(customer.name)) + "</span>" + escapeHtml(customer.name) + '</div></td><td>' + escapeHtml(customer.email) + '</td><td>' + escapeHtml(customer.phone) + '</td><td>' + escapeHtml(customer.address) + '</td><td><div class="row-actions"><button class="row-action" data-action="edit-customer" data-id="' + escapeHtml(customer.id) + '" aria-label="Edit pelanggan">✎</button><button class="row-action danger" data-action="delete-customer" data-id="' + escapeHtml(customer.id) + '" aria-label="Hapus pelanggan">×</button></div></td></tr>').join("");
    return pageHeading("Pelanggan", "Simpan informasi pelanggan agar penagihan lebih mudah.", pageAction("Tambah pelanggan", "new-customer")) +
      '<section class="table-panel"><div class="table-toolbar"><h2 class="panel-title">Daftar pelanggan <span class="toolbar-note">(' + data.customers.length + ')</span></h2><label class=\"search-box\"><span class=\"search-icon\">⌕</span><input type=\"search\" data-search=\"customers\" placeholder=\"Cari pelanggan...\" aria-label=\"Cari pelanggan\"></label></div><div class=\"table-wrap\"><table><thead><tr><th>Nama pelanggan</th><th>Email</th><th>Nomor telepon</th><th>Alamat</th><th>Aksi</th></tr></thead><tbody>' + (rows || '<tr><td colspan="5"><div class="empty-state">Belum ada pelanggan.</div></td></tr>') + "</tbody></table></div></section>";
  }
  function productsPage() {
    const rows = data.products.map((product) => '<tr><td><div class="customer-cell"><span class="mini-avatar">◇</span>' + escapeHtml(product.name) + '</div></td><td>' + escapeHtml(product.description || "—") + '</td><td class="amount-cell">' + formatMoney(product.price) + '</td><td><div class="row-actions"><button class="row-action" data-action="edit-product" data-id="' + escapeHtml(product.id) + '" aria-label="Edit produk">✎</button><button class="row-action danger" data-action="delete-product" data-id="' + escapeHtml(product.id) + '" aria-label="Hapus produk">×</button></div></td></tr>').join("");
    return pageHeading("Produk & Jasa", "Kelola katalog item yang dapat ditambahkan ke invoice.", pageAction("Tambah produk", "new-product")) +
      '<section class="table-panel"><div class="table-toolbar"><h2 class="panel-title">Katalog produk <span class="toolbar-note">(' + data.products.length + ')</span></h2><label class=\"search-box\"><span class=\"search-icon\">⌕</span><input type=\"search\" data-search=\"products\" placeholder=\"Cari produk...\" aria-label=\"Cari produk\"></label></div><div class=\"table-wrap\"><table><thead><tr><th>Nama item</th><th>Deskripsi</th><th>Harga</th><th>Aksi</th></tr></thead><tbody>' + (rows || '<tr><td colspan="4"><div class="empty-state">Belum ada produk atau jasa.</div></td></tr>') + "</tbody></table></div></section>";
  }
  function settingsPage() {
    return pageHeading("Pengaturan", "Sesuaikan identitas bisnis yang tampil pada invoice.") +
      '<section class="form-panel"><form id="settingsForm"><div class="form-section"><h2 class="form-section-title">Informasi bisnis</h2><div class="form-grid"><div class="field full"><label>Logo bisnis</label><div class="settings-logo-row"><div class="business-logo" id="logoPreview">' + (data.business.logo ? '<img src="' + escapeHtml(data.business.logo) + '" alt="Logo bisnis">' : "Logo") + '</div><div><input id="businessLogo" type="file" accept="image/png,image/jpeg,image/svg+xml" aria-label="Unggah logo bisnis"><p>PNG, JPG atau SVG. Maksimal 1 MB.</p></div></div></div><div class="field"><label for="businessName">Nama bisnis</label><input id="businessName" name="name" required value="' + escapeHtml(data.business.name) + '"></div><div class="field"><label for="businessEmail">Email bisnis</label><input id="businessEmail" name="email" type="email" required value="' + escapeHtml(data.business.email) + '"></div><div class="field"><label for="businessPhone">Nomor telepon</label><input id="businessPhone" name="phone" required value="' + escapeHtml(data.business.phone) + '"></div><div class="field full"><label for="businessAddress">Alamat bisnis</label><textarea id="businessAddress" name="address" required>' + escapeHtml(data.business.address) + '</textarea></div></div></div><div class="form-actions"><button class="btn" type="submit">Simpan pengaturan</button></div></form></section>';
  }

  function render() {
    const content = document.getElementById("appContent");
    const pages = { dashboard: dashboardPage, invoices: invoicesPage, customers: customersPage, products: productsPage, settings: settingsPage, "invoice-form": invoiceFormPage, "invoice-detail": invoiceDetailPage };
    const names = { dashboard: "Dashboard", invoices: "Invoice", customers: "Pelanggan", products: "Produk & Jasa", settings: "Pengaturan", "invoice-form": editingInvoiceId ? "Edit Invoice" : "Buat Invoice", "invoice-detail": "Detail Invoice" };
    document.getElementById("breadcrumbCurrent").textContent = names[currentPage] || "Dashboard";
    content.innerHTML = (pages[currentPage] || dashboardPage)();
    updateNav();
    if (currentPage === "invoice-form") updateInvoiceTotals();
    if (currentPage === "dashboard") drawChart();
  }
  function updateNav() {
    document.querySelectorAll(".nav-link").forEach((link) => link.classList.toggle("active", link.dataset.page === currentPage || (currentPage.startsWith("invoice-") && link.dataset.page === "invoices")));
  }
  function navigate(page) {
    currentPage = page;
    document.getElementById("sidebar").classList.remove("open");
    document.getElementById("sidebarBackdrop").classList.remove("open");
    render();
    window.scrollTo(0, 0);
  }

  function nextInvoiceNumber() {
    const year = new Date().getFullYear();
    const used = data.invoices.map((item) => Number((item.number.match(/(\d+)$/) || [])[1]) || 0);
    return "INV-" + year + "-" + String(Math.max(0, ...used) + 1).padStart(3, "0");
  }
  function invoiceFormPage() {
    const existing = editingInvoiceId ? data.invoices.find((invoice) => invoice.id === editingInvoiceId) : null;
    const invoice = existing || { number: nextInvoiceNumber(), issueDate: todayISO(), dueDate: plusDays(14), customerId: "", customerName: "", customerPhone: "", customerAddress: "", discount: 0, additionalFee: 0, tax: 11, notes: "", items: [{ productId: "", name: "", description: "", qty: 1, unit: "PCS", price: 0 }] };
    const customer = invoiceCustomer(invoice);
    const customerOptions = '<option value="">Pilih pelanggan tersimpan (opsional)</option>' + data.customers.map((entry) => '<option value="' + escapeHtml(entry.id) + '"' + selected(invoice.customerId, entry.id) + ">" + escapeHtml(entry.name) + "</option>").join("");
    const itemRows = (invoice.items.length ? invoice.items : [{ productId: "", name: "", description: "", qty: 1, unit: "PCS", price: 0 }]).map((item) => invoiceItemRow(item)).join("");
    const productOptions = data.products.map((product) => '<option value="' + escapeHtml(product.name) + '"></option>').join("");
    return pageHeading(existing ? "Edit invoice" : "Buat invoice baru", "Lengkapi detail invoice dan informasi pembayaran.") +
      '<form id="invoiceForm"><div class="content-grid"><div class="form-panel"><section class="form-section"><h2 class="form-section-title">Informasi invoice</h2><div class="form-grid three-col"><div class="field"><label for="invoiceNumber">Nomor invoice</label><input id="invoiceNumber" name="number" value="' + escapeHtml(invoice.number) + '" required></div><div class="field"><label for="invoiceDate">Tanggal invoice</label><input id="invoiceDate" name="issueDate" type="date" value="' + escapeHtml(invoice.issueDate) + '" required></div><div class="field"><label for="dueDate">Jatuh tempo</label><input id="dueDate" name="dueDate" type="date" value="' + escapeHtml(invoice.dueDate) + '" required></div></div></section><section class="form-section"><h2 class="form-section-title">Informasi customer</h2><div class="form-grid"><div class="field full"><label for="invoiceCustomerSelect">Customer tersimpan</label><select id="invoiceCustomerSelect" name="customerId">' + customerOptions + '</select><span class="field-hint">Pilih customer tersimpan atau isi detail secara manual.</span></div><div class="field"><label for="customerName">Nama customer</label><input id="customerName" name="customerName" required value="' + escapeHtml(customer.name === "Pelanggan dihapus" ? "" : customer.name) + '" placeholder="Nama customer"></div><div class="field"><label for="customerPhone">Nomor telepon</label><input id="customerPhone" name="customerPhone" value="' + escapeHtml(customer.phone) + '" placeholder="+62 ..."></div><div class="field full"><label for="customerAddress">Alamat customer</label><textarea id="customerAddress" name="customerAddress" placeholder="Alamat lengkap">' + escapeHtml(customer.address) + '</textarea></div></div></section><section class="form-section"><h2 class="form-section-title">Barang atau jasa</h2><datalist id="invoiceProductOptions">' + productOptions + '</datalist><datalist id="invoiceUnits"><option value="PCS"><option value="Unit"><option value="m"><option value="cm"><option value="kg"><option value="Box"><option value="Lusin"><option value="Paket"></datalist><div class="table-wrap"><table class="line-items"><thead><tr><th>Nama & deskripsi</th><th>Qty</th><th>Satuan</th><th>Harga satuan</th><th>Subtotal</th><th></th></tr></thead><tbody id="invoiceItems">' + itemRows + '</tbody></table></div><button type="button" class="add-line" data-action="add-line">+ Tambah barang / jasa</button></section><section class="form-section"><h2 class="form-section-title">Penyesuaian & catatan</h2><div class="form-grid three-col"><div class="field"><label for="invoiceDiscount">Diskon (Rp)</label><input id="invoiceDiscount" name="discount" type="number" min="0" step="1" value="' + Number(invoice.discount || 0) + '"></div><div class="field"><label for="invoiceAdditionalFee">Biaya tambahan (Rp)</label><input id="invoiceAdditionalFee" name="additionalFee" type="number" min="0" step="1" value="' + Number(invoice.additionalFee || 0) + '"></div><div class="field"><label for="invoiceTax">Pajak (%)</label><input id="invoiceTax" name="tax" type="number" min="0" max="100" step="0.1" value="' + Number(invoice.tax || 0) + '"></div><div class="field full"><label for="invoiceNotes">Catatan untuk customer</label><textarea id="invoiceNotes" name="notes" placeholder="Tambahkan catatan atau instruksi pembayaran...">' + escapeHtml(invoice.notes || "") + '</textarea></div></div><div class="totals-box" id="invoiceTotals"></div></section><div class="form-actions"><button type="button" class="btn btn-secondary" data-action="cancel-invoice">Batalkan</button><button class="btn" type="submit">Simpan invoice</button></div></div><aside class="summary-card"><h3>Ringkasan invoice</h3><div class="summary-total"><span>Grand total</span><strong id="summaryGrandTotal">Rp0</strong></div><div class="summary-detail"><div><span>Nomor</span><strong>' + escapeHtml(invoice.number) + '</strong></div><div><span>Status</span><strong>' + (existing ? statusLabel(getInvoiceStatus(existing)) : "Draft") + '</strong></div><div><span>Jumlah barang</span><strong id="summaryItemCount">1 item</strong></div></div><p class="summary-hint">Invoice tersimpan di browser. Jika server PHP/MySQL tersedia, data juga disimpan ke database.</p></aside></div></form>';
  }
  function invoiceItemRow(item) {
    return '<tr class="invoice-item-row"><td><input class="item-name" name="name" list="invoiceProductOptions" required value="' + escapeHtml(item.name || "") + '" placeholder="Nama barang / jasa"><input class="item-description" name="description" value="' + escapeHtml(item.description || "") + '" placeholder="Deskripsi (opsional)" aria-label="Deskripsi barang"></td><td><input class="item-qty" name="qty" type="number" min="0.01" step="0.01" value="' + Math.max(0.01, Number(item.qty) || 1) + '" aria-label="Kuantitas"></td><td><input class="item-unit" name="unit" list="invoiceUnits" required value="' + escapeHtml(item.unit || "PCS") + '" placeholder="Satuan" aria-label="Satuan"></td><td><input class="item-price" name="price" type="number" min="0" step="1" value="' + Number(item.price || 0) + '" aria-label="Harga per satuan"></td><td class="item-total">' + formatMoney(Number(item.qty || 1) * Number(item.price || 0)) + '</td><td><button type="button" class="line-item-remove" data-action="remove-line" aria-label="Hapus item">×</button></td></tr>';
  }
  function collectFormItems() {
    return Array.from(document.querySelectorAll(".invoice-item-row")).map((row) => {
      const name = row.querySelector('[name="name"]').value.trim();
      const product = data.products.find((entry) => entry.name.toLowerCase() === name.toLowerCase());
      return {
        productId: product ? product.id : "",
        name,
        description: row.querySelector('[name="description"]').value.trim(),
        qty: Number(row.querySelector('[name="qty"]').value) || 0,
        unit: row.querySelector('[name="unit"]').value.trim(),
        price: Number(row.querySelector('[name="price"]').value) || 0
      };
    });
  }
  function updateInvoiceTotals() {
    const form = document.getElementById("invoiceForm");
    if (!form) return;
    const items = collectFormItems();
    items.forEach((item, index) => {
      const row = document.querySelectorAll(".invoice-item-row")[index];
      row.querySelector(".item-total").textContent = formatMoney(item.qty * item.price);
    });
    const subtotal = items.reduce((sum, item) => sum + item.qty * item.price, 0);
    const discount = Math.min(subtotal, Number(form.elements.discount.value) || 0);
    const additionalFee = Math.max(0, Number(form.elements.additionalFee.value) || 0);
    const taxable = Math.max(0, subtotal - discount) + additionalFee;
    const tax = taxable * (Number(form.elements.tax.value) || 0) / 100;
    const total = taxable + tax;
    document.getElementById("invoiceTotals").innerHTML = '<div class="total-row"><span>Subtotal</span><strong>' + formatMoney(subtotal) + '</strong></div><div class="total-row"><span>Diskon</span><strong>− ' + formatMoney(discount) + '</strong></div><div class="total-row"><span>Biaya tambahan</span><strong>' + formatMoney(additionalFee) + '</strong></div><div class="total-row"><span>Pajak (' + (Number(form.elements.tax.value) || 0) + '%)</span><strong>' + formatMoney(tax) + '</strong></div><div class="total-row grand"><span>Grand total</span><strong>' + formatMoney(total) + "</strong></div>";
    document.getElementById("summaryGrandTotal").textContent = formatMoney(total);
    document.getElementById("summaryItemCount").textContent = items.reduce((sum, item) => sum + item.qty, 0) + " item";
  }
  function invoiceDetailPage() {
    const invoice = data.invoices.find((item) => item.id === editingInvoiceId);
    if (!invoice) { currentPage = "invoices"; return invoicesPage(); }
    const customer = invoiceCustomer(invoice);
    const business = data.business;
    const totals = invoiceTotals(invoice);
    const lineRows = invoice.items.map((item) => "<tr><td><strong>" + escapeHtml(item.name) + "</strong>" + (item.description ? '<div class="line-description">' + escapeHtml(item.description) + "</div>" : "") + '</td><td class="amount-cell">' + Number(item.qty) + " " + escapeHtml(item.unit || "PCS") + "</td><td>" + formatMoney(item.price) + '</td><td class="amount-cell">' + formatMoney(item.qty * item.price) + "</td></tr>").join("");
    return '<div class="page-heading no-print"><div><h1>Detail invoice</h1><p>Pratinjau invoice dan informasi pembayaran.</p></div><div class="heading-actions"><button class="btn btn-secondary" data-page="invoices">Kembali</button><button class="btn btn-secondary" data-action="edit-invoice" data-id="' + escapeHtml(invoice.id) + '">Edit</button><button class="btn btn-secondary" data-action="print-invoice">Cetak invoice</button><button class="btn" data-action="download-invoice">Unduh PDF</button></div></div>' +
      '<section class="detail-hero"><div class="business-identity">' + (business.logo ? '<img class="invoice-logo" src="' + escapeHtml(business.logo) + '" alt="Logo bisnis">' : "") + '<div><div class="detail-label">' + escapeHtml(business.name) + '</div><p class="business-contact">' + escapeHtml(business.address) + '<br>' + escapeHtml(business.phone) + " · " + escapeHtml(business.email) + '</p></div><h1>' + escapeHtml(invoice.number) + '</h1><span class="' + statusClass(getInvoiceStatus(invoice)) + '">' + statusLabel(getInvoiceStatus(invoice)) + '</span></div><div class="detail-total"><span>Grand total tagihan</span><strong>' + formatMoney(totals.total) + "</strong></div></section>" +
      '<div class="detail-grid"><article class="detail-card"><h3>Ditagihkan kepada</h3><strong>' + escapeHtml(customer.name) + '</strong><p>' + escapeHtml(customer.phone) + '</p><p>' + escapeHtml(customer.address) + '</p></article><article class="detail-card"><h3>Informasi invoice</h3><p>Nomor invoice: <strong>' + escapeHtml(invoice.number) + '</strong></p><p>Tanggal invoice: <strong>' + formatDate(invoice.issueDate) + '</strong></p><p>Jatuh tempo: <strong>' + formatDate(invoice.dueDate) + '</strong></p></article></div>' +
      '<section class="table-panel detail-table"><div class="table-wrap"><table><thead><tr><th>Barang / jasa</th><th>Kuantitas</th><th>Harga satuan</th><th>Subtotal</th></tr></thead><tbody>' + (lineRows || '<tr><td colspan="4" class="empty-state">Tidak ada item.</td></tr>') + '</tbody></table></div><div class="detail-totals"><div class="total-row"><span>Subtotal</span><strong>' + formatMoney(totals.subtotal) + '</strong></div><div class="total-row"><span>Diskon</span><strong>− ' + formatMoney(totals.discount) + '</strong></div><div class="total-row"><span>Biaya tambahan</span><strong>' + formatMoney(totals.additionalFee) + '</strong></div><div class="total-row"><span>Pajak (' + Number(invoice.tax || 0) + '%)</span><strong>' + formatMoney(totals.taxAmount) + '</strong></div><div class="total-row grand"><span>Grand total</span><strong>' + formatMoney(totals.total) + '</strong></div></div></section>' +
      (invoice.notes ? '<article class="detail-card"><h3>Catatan</h3><p>' + escapeHtml(invoice.notes) + "</p></article>" : "");
  }

  function openEntityModal(type, id) {
    const existing = id ? (type === "customer" ? data.customers : data.products).find((item) => item.id === id) : null;
    editingEntity = { type, id: id || null };
    const isCustomer = type === "customer";
    const title = (existing ? "Edit " : "Tambah ") + (isCustomer ? "pelanggan" : "produk");
    let fields;
    if (isCustomer) {
      fields = '<div class="form-grid"><div class="field full"><label>Nama pelanggan</label><input name="name" required value="' + escapeHtml(existing ? existing.name : "") + '" placeholder="Nama lengkap / perusahaan"></div><div class="field"><label>Email</label><input name="email" type="email" required value="' + escapeHtml(existing ? existing.email : "") + '" placeholder="nama@email.com"></div><div class="field"><label>Nomor telepon</label><input name="phone" required value="' + escapeHtml(existing ? existing.phone : "") + '" placeholder="+62 ..."></div><div class="field full"><label>Alamat</label><textarea name="address" required placeholder="Alamat pelanggan">' + escapeHtml(existing ? existing.address : "") + "</textarea></div></div>";
    } else {
      fields = '<div class="form-grid"><div class="field full"><label>Nama produk / jasa</label><input name="name" required value="' + escapeHtml(existing ? existing.name : "") + '" placeholder="Nama item"></div><div class="field full"><label>Deskripsi</label><textarea name="description" placeholder="Deskripsi singkat">' + escapeHtml(existing ? existing.description : "") + '</textarea></div><div class="field full"><label>Harga (Rp)</label><input name="price" type="number" min="0" step="1000" required value="' + (existing ? Number(existing.price) : "") + '" placeholder="0"></div></div>';
    }
    document.getElementById("modalRoot").innerHTML = '<div class="modal-backdrop" data-action="close-modal"><section class="modal" role="dialog" aria-modal="true" aria-labelledby="modalTitle"><div class="modal-header"><h2 id="modalTitle">' + title + '</h2><button class="modal-close" type="button" data-action="close-modal" aria-label="Tutup">×</button></div><form id="entityForm">' + fields + '<div class="modal-footer"><button type="button" class="btn btn-secondary" data-action="close-modal">Batal</button><button class="btn" type="submit">Simpan</button></div></form></section></div>';
    document.querySelector("#entityForm input").focus();
  }
  function closeModal() { document.getElementById("modalRoot").innerHTML = ""; editingEntity = null; }
  function confirmDelete(type, id) {
    const collection = type === "invoice" ? data.invoices : type === "customer" ? data.customers : data.products;
    const item = collection.find((entry) => entry.id === id);
    if (!item) return;
    const title = type === "invoice" ? item.number : item.name;
    const extra = type === "customer" && data.invoices.some((invoice) => invoice.customerId === id) ? "<br>Invoice terkait juga akan tetap tersimpan, tetapi referensi pelanggan akan terputus." : "";
    document.getElementById("modalRoot").innerHTML = '<div class="modal-backdrop" data-action="close-modal"><section class="modal" role="dialog" aria-modal="true" aria-labelledby="modalTitle"><div class="modal-header"><h2 id="modalTitle">Hapus data?</h2><button class="modal-close" data-action="close-modal" aria-label="Tutup">×</button></div><div class="modal-body">Apakah Anda yakin ingin menghapus <strong>' + escapeHtml(title) + "</strong>?" + extra + '</div><div class="modal-footer"><button class="btn btn-secondary" data-action="close-modal">Batal</button><button class="btn btn-danger" data-action="confirm-delete" data-type="' + type + '" data-id="' + escapeHtml(id) + '">Hapus</button></div></section></div>';
  }
  function renderSearch(kind, query) {
    const rows = document.querySelectorAll("tbody tr");
    rows.forEach((row) => { row.hidden = !row.textContent.toLowerCase().includes(query.toLowerCase()); });
  }

  function makeMonthlyData(count) {
    const now = new Date();
    const months = [];
    for (let offset = count - 1; offset >= 0; offset--) {
      const date = new Date(now.getFullYear(), now.getMonth() - offset, 1);
      const amount = data.invoices.filter((invoice) => {
        const issue = new Date(invoice.issueDate + "T00:00:00");
        return getInvoiceStatus(invoice) === "paid" && issue.getFullYear() === date.getFullYear() && issue.getMonth() === date.getMonth();
      }).reduce((sum, invoice) => sum + invoiceTotals(invoice).total, 0);
      months.push({ label: new Intl.DateTimeFormat("id-ID", { month: "short" }).format(date), amount });
    }
    return months;
  }
  function drawChart() {
    const canvas = document.getElementById("revenueChart");
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    const ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);
    const width = rect.width;
    const height = rect.height;
    const pad = { left: 47, right: 10, top: 10, bottom: 28 };
    const chartW = width - pad.left - pad.right;
    const chartH = height - pad.top - pad.bottom;
    const values = makeMonthlyData(Number(chartPeriod));
    const max = Math.max(1000000, ...values.map((entry) => entry.amount)) * 1.15;
    ctx.clearRect(0, 0, width, height);
    ctx.font = "10px DM Sans, sans-serif";
    ctx.textBaseline = "middle";
    for (let index = 0; index <= 4; index++) {
      const y = pad.top + chartH * index / 4;
      const amount = max * (4 - index) / 4;
      ctx.strokeStyle = "#eef1f6";
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(width - pad.right, y); ctx.stroke();
      ctx.fillStyle = "#a0aabb";
      ctx.textAlign = "left";
      ctx.fillText(amount >= 1000000 ? "Rp" + (amount / 1000000).toFixed(0) + " jt" : "Rp0", 0, y);
    }
    const points = values.map((entry, index) => ({
      x: pad.left + (values.length === 1 ? chartW / 2 : chartW * index / (values.length - 1)),
      y: pad.top + chartH - (entry.amount / max) * chartH,
      entry
    }));
    ctx.beginPath();
    points.forEach((point, index) => index ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y));
    ctx.lineTo(points[points.length - 1].x, pad.top + chartH);
    ctx.lineTo(points[0].x, pad.top + chartH);
    ctx.closePath();
    const gradient = ctx.createLinearGradient(0, pad.top, 0, height - pad.bottom);
    gradient.addColorStop(0, "rgba(66,99,235,.2)");
    gradient.addColorStop(1, "rgba(66,99,235,0)");
    ctx.fillStyle = gradient; ctx.fill();
    ctx.beginPath();
    points.forEach((point, index) => index ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y));
    ctx.strokeStyle = "#4263eb"; ctx.lineWidth = 2.5; ctx.lineJoin = "round"; ctx.stroke();
    points.forEach((point) => {
      ctx.beginPath(); ctx.arc(point.x, point.y, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = "#fff"; ctx.fill(); ctx.strokeStyle = "#4263eb"; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = "#8d99aa"; ctx.textAlign = "center"; ctx.textBaseline = "top";
      ctx.fillText(point.entry.label, point.x, height - pad.bottom + 10);
    });
    canvas.onmousemove = (event) => {
      const bounds = canvas.getBoundingClientRect();
      const x = event.clientX - bounds.left;
      const nearest = points.reduce((best, point) => Math.abs(point.x - x) < Math.abs(best.x - x) ? point : best, points[0]);
      const tooltip = document.getElementById("chartTooltip");
      tooltip.style.display = "block";
      tooltip.style.left = Math.min(width - 135, Math.max(0, nearest.x + 7)) + "px";
      tooltip.style.top = Math.max(0, nearest.y - 27) + "px";
      tooltip.textContent = nearest.entry.label + ": " + formatMoney(nearest.entry.amount);
    };
    canvas.onmouseleave = () => { const tooltip = document.getElementById("chartTooltip"); if (tooltip) tooltip.style.display = "none"; };
  }

  document.addEventListener("click", (event) => {
    const pageLink = event.target.closest("[data-page]");
    if (pageLink) { event.preventDefault(); navigate(pageLink.dataset.page); return; }
    const action = event.target.closest("[data-action]");
    if (!action) return;
    const id = action.dataset.id;
    switch (action.dataset.action) {
      case "new-invoice": editingInvoiceId = null; navigate("invoice-form"); break;
      case "cancel-invoice": navigate("invoices"); break;
      case "view-invoice": editingInvoiceId = id; navigate("invoice-detail"); break;
      case "edit-invoice": editingInvoiceId = id; navigate("invoice-form"); break;
      case "delete-invoice": confirmDelete("invoice", id); break;
      case "toggle-payment": {
        const invoice = data.invoices.find((item) => item.id === id);
        if (invoice) {
          const updated = Object.assign({}, invoice, { status: getInvoiceStatus(invoice) === "paid" ? "unpaid" : "paid" });
          saveRemoteInvoice(updated).then((saved) => {
            Object.assign(invoice, saved);
            saveData(); render(); toast(invoice.status === "paid" ? "Invoice ditandai sudah dibayar." : "Status invoice diubah menjadi belum dibayar.");
          }).catch((error) => toast(error.message, "error"));
        }
        break;
      }
      case "new-customer": openEntityModal("customer"); break;
      case "edit-customer": openEntityModal("customer", id); break;
      case "delete-customer": confirmDelete("customer", id); break;
      case "new-product": openEntityModal("product"); break;
      case "edit-product": openEntityModal("product", id); break;
      case "delete-product": confirmDelete("product", id); break;
      case "close-modal": if (action.classList.contains("modal-backdrop") && event.target !== action) return; closeModal(); break;
      case "confirm-delete": {
        const type = action.dataset.type;
        const list = type === "invoice" ? data.invoices : type === "customer" ? data.customers : data.products;
        const index = list.findIndex((entry) => entry.id === id);
        if (type === "invoice" && invoiceApiEnabled) {
          deleteRemoteInvoice(id).then(() => {
            if (index >= 0) list.splice(index, 1);
            if (editingInvoiceId === id) editingInvoiceId = null;
            saveData(); closeModal(); render(); toast("Invoice berhasil dihapus.");
          }).catch((error) => toast(error.message, "error"));
          break;
        }
        if (index >= 0) list.splice(index, 1);
        if (type === "invoice" && editingInvoiceId === id) editingInvoiceId = null;
        saveData(); closeModal(); render(); toast("Data berhasil dihapus."); break;
      }
      case "add-line": {
        const body = document.getElementById("invoiceItems");
        body.insertAdjacentHTML("beforeend", invoiceItemRow({ productId: "", name: "", description: "", qty: 1, unit: "PCS", price: 0 }));
        updateInvoiceTotals(); break;
      }
      case "remove-line": {
        const rows = document.querySelectorAll(".invoice-item-row");
        if (rows.length === 1) { toast("Invoice harus memiliki minimal satu item.", "error"); break; }
        action.closest("tr").remove(); updateInvoiceTotals(); break;
      }
      case "invoice-prev": invoicePage -= 1; render(); break;
      case "invoice-next": invoicePage += 1; render(); break;
      case "print-invoice": window.print(); break;
      case "download-invoice": window.print(); break;
    }
  });

  document.addEventListener("input", (event) => {
    if (event.target.id === "invoiceSearch") { invoiceQuery = event.target.value; invoicePage = 1; render(); const input = document.getElementById("invoiceSearch"); input.focus(); input.setSelectionRange(invoiceQuery.length, invoiceQuery.length); }
    if (event.target.matches("[data-search]")) renderSearch(event.target.dataset.search, event.target.value);
    if (event.target.closest("#invoiceForm") && (event.target.matches('[name="qty"],[name="price"],[name="discount"],[name="additionalFee"],[name="tax"]'))) updateInvoiceTotals();
  });
  document.addEventListener("change", (event) => {
    if (event.target.id === "invoiceFilter") { invoiceFilter = event.target.value; invoicePage = 1; render(); }
    if (event.target.id === "revenuePeriod") { chartPeriod = event.target.value; drawChart(); }
    if (event.target.matches("#invoiceForm [name=customerId]")) {
      const customer = data.customers.find((item) => item.id === event.target.value);
      if (customer) {
        document.getElementById("customerName").value = customer.name;
        document.getElementById("customerPhone").value = customer.phone;
        document.getElementById("customerAddress").value = customer.address;
      }
    }
    if (event.target.matches("#invoiceForm [name=name]")) {
      const product = data.products.find((item) => item.name.toLowerCase() === event.target.value.trim().toLowerCase());
      if (product) {
        const row = event.target.closest("tr");
        row.querySelector('[name="description"]').value = product.description || "";
        row.querySelector('[name="price"]').value = product.price;
        row.dataset.productId = product.id;
        updateInvoiceTotals();
      } else {
        event.target.closest("tr").dataset.productId = "";
      }
    }
    if (event.target.id === "businessLogo") readLogoFile(event.target.files[0]);
  });

  function readLogoFile(file) {
    if (!file) return;
    if (file.size > 1024 * 1024) { toast("Ukuran logo maksimal 1 MB.", "error"); return; }
    const reader = new FileReader();
    reader.onload = () => {
      data.business.logo = reader.result;
      document.getElementById("logoPreview").innerHTML = '<img src="' + escapeHtml(reader.result) + '" alt="Logo bisnis">';
    };
    reader.onerror = () => toast("Logo tidak dapat dibaca.", "error");
    reader.readAsDataURL(file);
  }

  document.addEventListener("submit", async (event) => {
    if (event.target.id === "invoiceForm") {
      event.preventDefault();
      const form = event.target;
      const formData = new FormData(form);
      const items = collectFormItems();
      if (!items.length || items.some((item) => !item.name || !item.unit || !Number.isFinite(item.qty) || item.qty <= 0 || !Number.isFinite(item.price) || item.price < 0)) { toast("Isi nama, satuan, kuantitas, dan harga item dengan nilai yang valid.", "error"); return; }
      if (formData.get("dueDate") < formData.get("issueDate")) { toast("Tanggal jatuh tempo tidak boleh sebelum tanggal invoice.", "error"); return; }
      const existing = editingInvoiceId ? data.invoices.find((item) => item.id === editingInvoiceId) : null;
      const invoice = {
        id: existing ? existing.id : "inv-" + Date.now(),
        number: String(formData.get("number")).trim(),
        customerId: formData.get("customerId"),
        customerName: String(formData.get("customerName")).trim(),
        customerPhone: String(formData.get("customerPhone") || "").trim(),
        customerAddress: String(formData.get("customerAddress") || "").trim(),
        issueDate: formData.get("issueDate"),
        dueDate: formData.get("dueDate"),
        status: existing ? existing.status : "unpaid",
        discount: Math.max(0, Number(formData.get("discount")) || 0),
        additionalFee: Math.max(0, Number(formData.get("additionalFee")) || 0),
        tax: Math.min(100, Math.max(0, Number(formData.get("tax")) || 0)),
        notes: String(formData.get("notes") || "").trim(),
        items
      };
      const duplicate = data.invoices.some((item) => item.number.toLowerCase() === invoice.number.toLowerCase() && item.id !== invoice.id);
      if (duplicate) { toast("Nomor invoice sudah digunakan.", "error"); return; }
      try {
        const savedInvoice = await saveRemoteInvoice(invoice);
        if (existing) Object.assign(existing, savedInvoice); else data.invoices.unshift(savedInvoice);
        if (saveData()) { editingInvoiceId = savedInvoice.id; toast(existing ? "Invoice berhasil diperbarui." : "Invoice berhasil dibuat."); navigate("invoice-detail"); }
      } catch (error) {
        toast(error.message, "error");
      }
    }
    if (event.target.id === "entityForm") {
      event.preventDefault();
      const form = new FormData(event.target);
      const type = editingEntity.type;
      const collection = type === "customer" ? data.customers : data.products;
      const existing = editingEntity.id ? collection.find((entry) => entry.id === editingEntity.id) : null;
      const entity = type === "customer"
        ? { id: existing ? existing.id : "c-" + Date.now(), name: String(form.get("name")).trim(), email: String(form.get("email")).trim(), phone: String(form.get("phone")).trim(), address: String(form.get("address")).trim() }
        : { id: existing ? existing.id : "p-" + Date.now(), name: String(form.get("name")).trim(), description: String(form.get("description") || "").trim(), price: Math.max(0, Number(form.get("price")) || 0) };
      if (existing) Object.assign(existing, entity); else collection.unshift(entity);
      if (saveData()) { closeModal(); render(); toast((existing ? "Data berhasil diperbarui." : "Data berhasil ditambahkan.")); }
    }
    if (event.target.id === "settingsForm") {
      event.preventDefault();
      const form = new FormData(event.target);
      data.business.name = String(form.get("name")).trim();
      data.business.email = String(form.get("email")).trim();
      data.business.phone = String(form.get("phone")).trim();
      data.business.address = String(form.get("address")).trim();
      if (saveData()) { render(); toast("Pengaturan bisnis berhasil disimpan."); }
    }
  });

  document.getElementById("menuToggle").addEventListener("click", () => {
    document.getElementById("sidebar").classList.toggle("open");
    document.getElementById("sidebarBackdrop").classList.toggle("open");
  });
  document.querySelector(".notification-button").addEventListener("click", () => toast("Tidak ada notifikasi baru."));
  document.querySelector(".profile-menu").addEventListener("click", () => toast("Anda masuk sebagai administrator demo."));
  document.getElementById("sidebarBackdrop").addEventListener("click", () => {
    document.getElementById("sidebar").classList.remove("open");
    document.getElementById("sidebarBackdrop").classList.remove("open");
  });
  const today = new Date();
  document.getElementById("todayLabel").textContent = new Intl.DateTimeFormat("id-ID", { weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(today);
  window.addEventListener("resize", () => { if (currentPage === "dashboard") drawChart(); });
  render();
  loadRemoteInvoices();
})();
