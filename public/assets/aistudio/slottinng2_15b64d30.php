<?php
declare(strict_types=1);

session_start();
require __DIR__ . '/api/db.php';

function e(string $value): string
{
    return htmlspecialchars($value, ENT_QUOTES, 'UTF-8');
}

function seed_defaults(PDO $pdo): void
{
    $rooms = [
        ['switch-desk', 'Switch System Desk', 'Individual Desk', 10, 120, 'S'],
        ['pc-desk', 'PC Desk', 'Computer Desk', 10, 180, 'PC'],
        ['group-table', 'Group Table', 'Student Group Seat', 10, 150, 'G'],
        ['board-room', 'Board Room', 'Private Room', 2, 500, 'BR'],
    ];

    $roomSql = "INSERT INTO rooms (id, name, type, capacity, price, seat_prefix, active)
        VALUES (?, ?, ?, ?, ?, ?, 1)
        ON DUPLICATE KEY UPDATE name=VALUES(name), type=VALUES(type), capacity=VALUES(capacity), price=VALUES(price), seat_prefix=VALUES(seat_prefix), active=1";
    $roomStmt = $pdo->prepare($roomSql);
    foreach ($rooms as $room) {
        $roomStmt->execute($room);
    }

    $slots = [
        ['morning', 'Morning', '06:00:00', '10:00:00'],
        ['midday', 'Midday', '10:00:00', '14:00:00'],
        ['evening', 'Evening', '14:00:00', '18:00:00'],
        ['night', 'Night', '18:00:00', '22:00:00'],
        ['full-day', 'Full Day', '06:00:00', '22:00:00'],
    ];

    $slotSql = "INSERT INTO slots (id, label, start_time, end_time, active)
        VALUES (?, ?, ?, ?, 1)
        ON DUPLICATE KEY UPDATE label=VALUES(label), start_time=VALUES(start_time), end_time=VALUES(end_time), active=1";
    $slotStmt = $pdo->prepare($slotSql);
    foreach ($slots as $slot) {
        $slotStmt->execute($slot);
    }
}

function load_rooms(PDO $pdo): array
{
    return $pdo->query("SELECT id, name, type, capacity, price, seat_prefix FROM rooms WHERE active=1 ORDER BY FIELD(id, 'switch-desk', 'pc-desk', 'group-table', 'board-room'), name")->fetchAll();
}

function load_slots(PDO $pdo): array
{
    return $pdo->query("SELECT id, label, LEFT(start_time, 5) AS start_time, LEFT(end_time, 5) AS end_time FROM slots WHERE active=1 ORDER BY start_time")->fetchAll();
}

function find_by_id(array $items, string $id): ?array
{
    foreach ($items as $item) {
        if ((string) $item['id'] === $id) {
            return $item;
        }
    }
    return null;
}

$message = '';
$messageType = '';
$rooms = [];
$slots = [];
$bookings = [];
$selectedRoom = null;
$selectedSlot = null;
$selectedDate = date('Y-m-d');
$currentUser = isset($_SESSION['elite_user']) && is_array($_SESSION['elite_user']) ? $_SESSION['elite_user'] : null;

try {
    $pdo = db();
    ensure_schema($pdo);
    seed_defaults($pdo);
    $rooms = load_rooms($pdo);
    $slots = load_slots($pdo);

    $selectedRoomId = $_GET['room'] ?? ($_POST['room_id'] ?? ($rooms[0]['id'] ?? ''));
    $selectedSlotId = $_GET['slot'] ?? ($_POST['slot_id'] ?? ($slots[0]['id'] ?? ''));
    $selectedDate = $_GET['date'] ?? ($_POST['booking_date'] ?? date('Y-m-d'));

    $selectedRoom = find_by_id($rooms, (string) $selectedRoomId) ?? ($rooms[0] ?? null);
    $selectedSlot = find_by_id($slots, (string) $selectedSlotId) ?? ($slots[0] ?? null);

    if ($_SERVER['REQUEST_METHOD'] === 'POST' && $selectedRoom && $selectedSlot) {
        $seatId = trim((string) ($_POST['seat_id'] ?? ''));
        $userName = trim((string) ($currentUser['fullName'] ?? ''));
        $phone = trim((string) ($currentUser['phone'] ?? ''));
        $email = trim((string) ($currentUser['email'] ?? ''));
        $location = trim((string) ($currentUser['location'] ?? ''));
        $notes = trim((string) ($_POST['notes'] ?? ''));
        $paymentMethod = trim((string) ($_POST['payment_method'] ?? 'cash'));
        $paymentReference = '';
        $paymentStatus = 'unpaid';

        $check = $pdo->prepare("SELECT COUNT(*) FROM bookings WHERE room_id=? AND slot_id=? AND booking_date=? AND seat_id=? AND status NOT IN ('rejected', 'cancelled')");
        $check->execute([$selectedRoom['id'], $selectedSlot['id'], $selectedDate, $seatId]);

        if (!$currentUser) {
            $message = 'Please login from User Access before booking a desk.';
            $messageType = 'bad';
        } elseif ($seatId === '' || $userName === '' || $phone === '') {
            $message = 'User account details are missing. Please login again.';
            $messageType = 'bad';
        } elseif ((int) $check->fetchColumn() > 0) {
            $message = 'This desk or room is already booked. Please select another one.';
            $messageType = 'bad';
        } else {
            $bookingId = 'booking-' . time() . '-' . random_int(1000, 9999);
            $insert = $pdo->prepare("INSERT INTO bookings (id, user_id, user_name, phone, email, location, room_id, room_name, slot_id, slot_label, seat_id, seat_label, booking_date, notes, amount, payment_method, payment_reference, payment_status, status, source)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'slotting-page')");
            $insert->execute([
                $bookingId,
                $currentUser['id'],
                $userName,
                $phone,
                $email,
                $location,
                $selectedRoom['id'],
                $selectedRoom['name'],
                $selectedSlot['id'],
                $selectedSlot['label'],
                $seatId,
                $seatId,
                $selectedDate,
                $notes,
                (float) $selectedRoom['price'],
                $paymentMethod,
                $paymentReference,
                $paymentStatus,
            ]);
            $message = 'Booking request saved in MySQL. Admin can approve it from dashboard.';
            $messageType = 'good';
        }
    }

    if ($selectedRoom && $selectedSlot) {
        $bookingStmt = $pdo->prepare("SELECT seat_id, user_name, status FROM bookings WHERE room_id=? AND slot_id=? AND booking_date=? AND status NOT IN ('rejected', 'cancelled')");
        $bookingStmt->execute([$selectedRoom['id'], $selectedSlot['id'], $selectedDate]);
        $bookings = $bookingStmt->fetchAll();
    }
} catch (Throwable $error) {
    $message = 'Database error: ' . $error->getMessage();
    $messageType = 'bad';
}

$bookedSeats = [];
foreach ($bookings as $booking) {
    $bookedSeats[(string) $booking['seat_id']] = $booking;
}

$capacity = $selectedRoom ? (int) $selectedRoom['capacity'] : 0;
$seatPrefix = $selectedRoom ? (string) $selectedRoom['seat_prefix'] : 'S';
$isBoardRoom = $selectedRoom && (string) $selectedRoom['id'] === 'board-room';
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Slotting System - Elite Study Rooms</title>
    <link rel="stylesheet" href="portal.css">
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.2/css/all.min.css">
</head>
<body>
    <main class="shell">
        <header class="topbar">
            <a class="brand" href="firstpageweb.html">
                <span class="brand-mark"><i class="fa-solid fa-calendar-check"></i></span>
                <span>ELITE<br><small>Slotting System</small></span>
            </a>
            <nav class="nav-actions">
                <a class="button secondary" href="firstpageweb.html"><i class="fa-solid fa-house"></i> Home</a>
                <a class="button secondary" href="adminpass.html"><i class="fa-solid fa-user-shield"></i> Admin</a>
                <a class="button secondary" href="userauth.php"><i class="fa-solid fa-user"></i> User Access</a>
            </nav>
        </header>

        <section class="hero">
            <div class="hero-panel">
                <p class="eyebrow"><i class="fa-solid fa-database"></i> XAMPP MySQL Slotting</p>
                <h1>Pick an exact desk or board room.</h1>
                <p class="lead">This PHP page reads and writes directly to your XAMPP MySQL database using the `rooms`, `slots`, and `bookings` tables.</p>
                <div class="status-strip">
                    <div class="metric"><strong><?php echo count($rooms); ?></strong><span>Room Types</span></div>
                    <div class="metric"><strong><?php echo count($slots); ?></strong><span>Time Slots</span></div>
                    <div class="metric"><strong><?php echo count($bookedSeats); ?></strong><span>Booked Now</span></div>
                </div>
                <div class="notice <?php echo $currentUser ? 'good' : 'bad'; ?>">
                    <?php echo $currentUser ? e('Logged in as ' . $currentUser['fullName'] . ' | ' . $currentUser['location']) : 'Please login first from User Access to save bookings in XAMPP MySQL.'; ?>
                </div>
                <?php if ($message !== ''): ?>
                    <div class="notice <?php echo e($messageType); ?>"><?php echo e($message); ?></div>
                <?php endif; ?>
            </div>

            <form class="panel grid" method="post" id="slottingForm">
                <div class="toolbar">
                    <div>
                        <p class="eyebrow"><i class="fa-solid fa-chair"></i> Reservation Map</p>
                        <h2>Book Your Slot</h2>
                    </div>
                    <span class="badge">XAMPP MySQL</span>
                </div>

                <div class="grid two">
                    <div class="field">
                        <label for="roomPicker">Room / Zone</label>
                        <select id="roomPicker" name="room_id">
                            <?php foreach ($rooms as $room): ?>
                                <option value="<?php echo e((string) $room['id']); ?>" <?php echo $selectedRoom && $selectedRoom['id'] === $room['id'] ? 'selected' : ''; ?>>
                                    <?php echo e($room['name'] . ' - ' . $room['type'] . ' - Rs.' . $room['price']); ?>
                                </option>
                            <?php endforeach; ?>
                        </select>
                    </div>
                    <div class="field">
                        <label for="slotPicker">Time Slot</label>
                        <select id="slotPicker" name="slot_id">
                            <?php foreach ($slots as $slot): ?>
                                <option value="<?php echo e((string) $slot['id']); ?>" <?php echo $selectedSlot && $selectedSlot['id'] === $slot['id'] ? 'selected' : ''; ?>>
                                    <?php echo e($slot['label'] . ' | ' . $slot['start_time'] . ' - ' . $slot['end_time']); ?>
                                </option>
                            <?php endforeach; ?>
                        </select>
                    </div>
                </div>

                <div class="field">
                    <label for="datePicker">Date</label>
                    <input id="datePicker" type="date" name="booking_date" value="<?php echo e($selectedDate); ?>" required>
                </div>

                <input type="hidden" name="seat_id" id="seatId" required>

                <div class="field">
                    <label>Desk / Room Map</label>
                    <div class="reservation-map">
                        <div class="map-legend">
                            <span><i class="legend-dot free"></i>Available</span>
                            <span><i class="legend-dot selected"></i>Selected</span>
                            <span><i class="legend-dot booked"></i>Booked</span>
                        </div>
                        <div class="seat-map <?php echo $isBoardRoom ? 'board' : ''; ?>" id="seatMap">
                            <?php for ($index = 1; $index <= $capacity; $index++): ?>
                                <?php
                                $seatId = $seatPrefix . $index;
                                $booked = isset($bookedSeats[$seatId]);
                                $seatText = $isBoardRoom ? 'Board Room ' . $index : $seatId;
                                ?>
                                <button class="seat" type="button" data-seat="<?php echo e($seatId); ?>" <?php echo $booked ? 'disabled' : ''; ?>>
                                    <?php echo e($seatText); ?>
                                </button>
                            <?php endfor; ?>
                        </div>
                    </div>
                </div>

                <div class="grid two">
                    <div class="field">
                        <label for="userName">Full Name</label>
                        <input id="userName" name="user_name" value="<?php echo e((string) ($currentUser['fullName'] ?? '')); ?>" required placeholder="Student name" readonly>
                    </div>
                    <div class="field">
                        <label for="phone">Phone</label>
                        <input id="phone" name="phone" value="<?php echo e((string) ($currentUser['phone'] ?? '')); ?>" required inputmode="tel" placeholder="10 digit mobile" readonly>
                    </div>
                </div>

                <div class="grid two">
                    <div class="field">
                        <label for="email">Email</label>
                        <input id="email" name="email" type="email" value="<?php echo e((string) ($currentUser['email'] ?? '')); ?>" placeholder="student@email.com" readonly>
                    </div>
                    <div class="field">
                        <label for="userLocation">Location</label>
                        <input id="userLocation" value="<?php echo e((string) ($currentUser['location'] ?? '')); ?>" placeholder="Account location" readonly>
                    </div>
                </div>

                <div class="field">
                    <label for="notes">Notes</label>
                    <textarea id="notes" name="notes" placeholder="Optional request"></textarea>
                </div>

                <div class="grid two">
                    <div class="field">
                        <label for="paymentMethod">Payment Method</label>
                        <select id="paymentMethod" name="payment_method" required>
                            <option value="cash">Cash at Desk</option>
                        </select>
                    </div>
                    <div class="field">
                        <label for="paymentReference">Payment Reference</label>
                        <input id="paymentReference" name="payment_reference" value="After approval from admin" readonly>
                    </div>
                </div>

                <div class="notice">
                    Amount: Rs.<?php echo e((string) ($selectedRoom['price'] ?? 0)); ?> | Payment starts after admin approval and token is generated after payment confirmation.
                </div>

                <button class="button" type="submit">
                    <i class="fa-solid fa-paper-plane"></i> Save Booking Request
                </button>
            </form>
        </section>
    </main>

    <script>
        const roomPicker = document.getElementById('roomPicker');
        const slotPicker = document.getElementById('slotPicker');
        const datePicker = document.getElementById('datePicker');
        const seatId = document.getElementById('seatId');

        function reloadMap() {
            const params = new URLSearchParams({
                room: roomPicker.value,
                slot: slotPicker.value,
                date: datePicker.value
            });
            window.location.href = 'slottinng2.php?' + params.toString();
        }

        roomPicker.addEventListener('change', reloadMap);
        slotPicker.addEventListener('change', reloadMap);
        datePicker.addEventListener('change', reloadMap);

        document.querySelectorAll('[data-seat]').forEach((button) => {
            button.addEventListener('click', () => {
                document.querySelectorAll('[data-seat]').forEach((item) => item.setAttribute('aria-pressed', 'false'));
                button.setAttribute('aria-pressed', 'true');
                seatId.value = button.dataset.seat;
            });
        });

        document.getElementById('slottingForm').addEventListener('submit', (event) => {
            if (!seatId.value) {
                event.preventDefault();
                alert('Please select one available desk or room.');
            }
        });
    </script>
</body>
</html>
