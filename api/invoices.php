<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');

function respond(int $status, array $body): void
{
    http_response_code($status);
    echo json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function database(): PDO
{
    $host = getenv('DB_HOST') ?: '127.0.0.1';
    $name = getenv('DB_NAME') ?: 'invoiceflow';
    $user = getenv('DB_USER') ?: 'root';
    $password = getenv('DB_PASSWORD') ?: '';
    $dsn = 'mysql:host=' . $host . ';dbname=' . $name . ';charset=utf8mb4';

    return new PDO($dsn, $user, $password, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
}

function fetchInvoices(PDO $pdo): array
{
    $invoices = $pdo->query(
        'SELECT id, invoice_number, customer_id, customer_name, customer_phone, customer_address,
                issue_date, due_date, status, discount, additional_fee, tax, notes
         FROM invoices ORDER BY issue_date DESC, created_at DESC'
    )->fetchAll();

    if (!$invoices) {
        return [];
    }

    $ids = array_column($invoices, 'id');
    $placeholders = implode(',', array_fill(0, count($ids), '?'));
    $statement = $pdo->prepare(
        'SELECT invoice_id, product_id, name, description, quantity, unit, unit_price
         FROM invoice_items WHERE invoice_id IN (' . $placeholders . ')
         ORDER BY invoice_id, position, id'
    );
    $statement->execute($ids);
    $itemsByInvoice = [];
    foreach ($statement->fetchAll() as $item) {
        $itemsByInvoice[$item['invoice_id']][] = [
            'productId' => $item['product_id'] ?? '',
            'name' => $item['name'],
            'description' => $item['description'],
            'qty' => (float) $item['quantity'],
            'unit' => $item['unit'],
            'price' => (float) $item['unit_price'],
        ];
    }

    return array_map(static function (array $invoice) use ($itemsByInvoice): array {
        return [
            'id' => $invoice['id'],
            'number' => $invoice['invoice_number'],
            'customerId' => $invoice['customer_id'] ?? '',
            'customerName' => $invoice['customer_name'],
            'customerPhone' => $invoice['customer_phone'],
            'customerAddress' => $invoice['customer_address'],
            'issueDate' => $invoice['issue_date'],
            'dueDate' => $invoice['due_date'],
            'status' => $invoice['status'],
            'discount' => (float) $invoice['discount'],
            'additionalFee' => (float) $invoice['additional_fee'],
            'tax' => (float) $invoice['tax'],
            'notes' => $invoice['notes'],
            'items' => $itemsByInvoice[$invoice['id']] ?? [],
        ];
    }, $invoices);
}

function validDate($value): bool
{
    if (!is_string($value)) {
        return false;
    }
    $date = DateTime::createFromFormat('!Y-m-d', $value);
    return $date !== false && $date->format('Y-m-d') === $value;
}

function textValue($value, string $field): string
{
    if (!is_string($value) && !is_numeric($value)) {
        respond(422, ['error' => 'Nilai ' . $field . ' harus berupa teks.']);
    }
    return trim((string) $value);
}

function nonNegativeNumber($value, string $field): float
{
    if (!is_numeric($value) || !is_finite((float) $value) || (float) $value < 0) {
        respond(422, ['error' => 'Nilai ' . $field . ' harus berupa angka nol atau lebih.']);
    }
    return (float) $value;
}

function saveInvoice(PDO $pdo): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || strlen($raw) > 1048576) {
        respond(413, ['error' => 'Ukuran data invoice tidak valid.']);
    }
    $invoice = json_decode($raw, true);
    if (!is_array($invoice)) {
        respond(400, ['error' => 'Data invoice harus berupa JSON yang valid.']);
    }

    $number = textValue($invoice['number'] ?? '', 'nomor invoice');
    $customerName = textValue($invoice['customerName'] ?? '', 'nama customer');
    $issueDate = $invoice['issueDate'] ?? null;
    $dueDate = $invoice['dueDate'] ?? null;
    $items = $invoice['items'] ?? null;
    if ($number === '' || strlen($number) > 100 || $customerName === '' ||
        !validDate($issueDate) || !validDate($dueDate) || $dueDate < $issueDate ||
        !is_array($items) || count($items) < 1 || count($items) > 200) {
        respond(422, ['error' => 'Nomor, customer, tanggal, dan minimal satu item invoice wajib diisi dengan benar.']);
    }

    $cleanItems = [];
    foreach ($items as $item) {
        if (!is_array($item)) {
            respond(422, ['error' => 'Format item invoice tidak valid.']);
        }
        $name = textValue($item['name'] ?? '', 'nama item');
        $unit = textValue($item['unit'] ?? '', 'satuan');
        $quantity = $item['qty'] ?? null;
        if ($name === '' || strlen($name) > 255 || $unit === '' || strlen($unit) > 80 ||
            !is_numeric($quantity) || !is_finite((float) $quantity) || (float) $quantity <= 0) {
            respond(422, ['error' => 'Nama, satuan, dan kuantitas setiap item wajib valid.']);
        }
        $cleanItems[] = [
            'productId' => textValue($item['productId'] ?? '', 'ID produk'),
            'name' => $name,
            'description' => textValue($item['description'] ?? '', 'deskripsi item'),
            'qty' => (float) $quantity,
            'unit' => $unit,
            'price' => nonNegativeNumber($item['price'] ?? null, 'harga satuan'),
        ];
    }

    $id = textValue($invoice['id'] ?? '', 'ID invoice');
    if ($id === '') {
        $id = 'inv-' . bin2hex(random_bytes(16));
    }
    if (strlen($id) > 64) {
        respond(422, ['error' => 'ID invoice tidak valid.']);
    }

    $status = ($invoice['status'] ?? 'unpaid') === 'paid' ? 'paid' : 'unpaid';
    $discount = nonNegativeNumber($invoice['discount'] ?? 0, 'diskon');
    $additionalFee = nonNegativeNumber($invoice['additionalFee'] ?? 0, 'biaya tambahan');
    $tax = nonNegativeNumber($invoice['tax'] ?? 0, 'pajak');
    if ($tax > 100) {
        respond(422, ['error' => 'Pajak tidak boleh lebih dari 100%.']);
    }

    $pdo->beginTransaction();
    try {
        $statement = $pdo->prepare(
            'INSERT INTO invoices
                (id, invoice_number, customer_id, customer_name, customer_phone, customer_address,
                 issue_date, due_date, status, discount, additional_fee, tax, notes)
             VALUES
                (:id, :invoice_number, :customer_id, :customer_name, :customer_phone, :customer_address,
                 :issue_date, :due_date, :status, :discount, :additional_fee, :tax, :notes)
             ON DUPLICATE KEY UPDATE
                invoice_number = VALUES(invoice_number), customer_id = VALUES(customer_id),
                customer_name = VALUES(customer_name), customer_phone = VALUES(customer_phone),
                customer_address = VALUES(customer_address), issue_date = VALUES(issue_date),
                due_date = VALUES(due_date), status = VALUES(status), discount = VALUES(discount),
                additional_fee = VALUES(additional_fee), tax = VALUES(tax), notes = VALUES(notes)'
        );
        $statement->execute([
            ':id' => $id,
            ':invoice_number' => $number,
            ':customer_id' => textValue($invoice['customerId'] ?? '', 'ID customer') ?: null,
            ':customer_name' => $customerName,
            ':customer_phone' => textValue($invoice['customerPhone'] ?? '', 'nomor telepon'),
            ':customer_address' => textValue($invoice['customerAddress'] ?? '', 'alamat customer'),
            ':issue_date' => $issueDate,
            ':due_date' => $dueDate,
            ':status' => $status,
            ':discount' => $discount,
            ':additional_fee' => $additionalFee,
            ':tax' => $tax,
            ':notes' => textValue($invoice['notes'] ?? '', 'catatan'),
        ]);

        $pdo->prepare('DELETE FROM invoice_items WHERE invoice_id = ?')->execute([$id]);
        $itemStatement = $pdo->prepare(
            'INSERT INTO invoice_items
                (invoice_id, product_id, name, description, quantity, unit, unit_price, position)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        );
        foreach ($cleanItems as $position => $item) {
            $itemStatement->execute([
                $id,
                $item['productId'] ?: null,
                $item['name'],
                $item['description'],
                $item['qty'],
                $item['unit'],
                $item['price'],
                $position,
            ]);
        }
        $pdo->commit();
    } catch (Throwable $error) {
        $pdo->rollBack();
        throw $error;
    }

    $saved = array_values(array_filter(fetchInvoices($pdo), static function (array $entry) use ($id): bool {
        return $entry['id'] === $id;
    }));
    return $saved[0];
}

try {
    $pdo = database();
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

    if ($method === 'GET') {
        respond(200, ['invoices' => fetchInvoices($pdo)]);
    }
    if ($method === 'POST') {
        respond(200, ['invoice' => saveInvoice($pdo)]);
    }
    if ($method === 'DELETE') {
        $id = trim((string) ($_GET['id'] ?? ''));
        if ($id === '') {
            respond(400, ['error' => 'ID invoice wajib diisi.']);
        }
        $statement = $pdo->prepare('DELETE FROM invoices WHERE id = ?');
        $statement->execute([$id]);
        if ($statement->rowCount() === 0) {
            respond(404, ['error' => 'Invoice tidak ditemukan.']);
        }
        respond(200, ['deleted' => true]);
    }

    header('Allow: GET, POST, DELETE');
    respond(405, ['error' => 'Metode request tidak didukung.']);
} catch (PDOException $error) {
    error_log('InvoiceFlow database request failed: ' . $error->getMessage());
    if ((string) $error->getCode() === '23000') {
        respond(409, ['error' => 'Nomor invoice sudah digunakan.']);
    }
    respond(500, ['error' => 'Database invoice tidak dapat diproses. Periksa konfigurasi MySQL server.']);
} catch (Throwable $error) {
    error_log('InvoiceFlow API request failed: ' . $error->getMessage());
    respond(500, ['error' => 'Permintaan invoice tidak dapat diproses.']);
}
