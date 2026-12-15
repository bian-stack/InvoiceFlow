# InvoiceFlow

InvoiceFlow is a responsive invoice dashboard. It can run as a static website using browser LocalStorage, or save invoice records to MySQL through the included PHP API.

## Run with PHP and MySQL

1. Import [`database/schema.sql`](database/schema.sql) into MySQL.
2. Set `DB_HOST`, `DB_NAME`, `DB_USER`, and `DB_PASSWORD` in the PHP server environment. The defaults are `127.0.0.1`, `invoiceflow`, `root`, and an empty password; use credentials appropriate for your server.
3. From the project root, start PHP's local server with `php -S localhost:8000`.
4. Open `http://localhost:8000`. The app checks `api/invoices.php` and uses MySQL for invoice history and invoice create, edit, payment-status, and delete operations when the API is available.

The existing customer, product, and business settings remain in browser LocalStorage. The invoice database stores a snapshot of customer contact details and line items so invoice history stays readable if those details later change.

## Static hosting

Without PHP/MySQL, the app continues to use LocalStorage in the current browser. This mode does not synchronize records between devices or browsers.

## Downloading a PDF

Open an invoice and select **Unduh PDF**. In the browser's print dialog, choose **Save as PDF** (or the equivalent option). **Cetak invoice** opens the same print-ready invoice for a physical printer.
