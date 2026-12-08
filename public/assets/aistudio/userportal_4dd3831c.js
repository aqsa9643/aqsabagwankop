(function () {
  const defaultRooms = [
    { id: "switch-desk", name: "Switch System Desk", type: "Individual Desk", capacity: 10, price: 120, seatPrefix: "S" },
    { id: "pc-desk", name: "PC Desk", type: "Computer Desk", capacity: 10, price: 180, seatPrefix: "PC" },
    { id: "group-table", name: "Group Table", type: "Student Group Seat", capacity: 10, price: 150, seatPrefix: "G" },
    { id: "board-room", name: "Board Room", type: "Private Room", capacity: 2, price: 500, seatPrefix: "BR" }
  ];

  const defaultSlots = [
    { id: "morning", label: "Morning", start: "06:00", end: "10:00" },
    { id: "midday", label: "Midday", start: "10:00", end: "14:00" },
    { id: "evening", label: "Evening", start: "14:00", end: "18:00" },
    { id: "night", label: "Night", start: "18:00", end: "22:00" },
    { id: "full-day", label: "Full Day", start: "06:00", end: "22:00" }
  ];

  const storeKey = "elite-study-room-demo-db";
  const $ = (id) => document.getElementById(id);
  const todayIso = () => new Date().toISOString().slice(0, 10);
  const requestedBooking = new URLSearchParams(window.location.search);

  const state = {
    rooms: defaultRooms,
    slots: defaultSlots,
    bookings: [],
    occupancyBookings: [],
    selectedSlotId: "morning",
    selectedSeatId: "",
    dataSource: "local",
    user: null
  };

  const mysqlApi = "./api/booking_api.php";
  const authApi = "./api/user_auth.php";
  let firestoreDb = null;

  async function mysqlRequest(action, payload) {
    const url = action ? `${mysqlApi}?action=${encodeURIComponent(action)}` : mysqlApi;
    const response = await fetch(url, {
      method: payload ? "POST" : "GET",
      headers: payload ? { "Content-Type": "application/json" } : undefined,
      body: payload ? JSON.stringify(payload) : undefined
    });
    const result = await response.json();
    if (!response.ok || !result.ok) {
      throw new Error(result.error || "MySQL API request failed");
    }
    return result;
  }

  async function readMysqlDb() {
    const result = await mysqlRequest("");
    state.dataSource = "mysql";
    return result.data;
  }

  async function authRequest(action, payload) {
    const response = await fetch(authApi, {
      method: payload ? "POST" : "GET",
      headers: payload ? { "Content-Type": "application/json" } : undefined,
      body: payload ? JSON.stringify({ action, ...payload }) : undefined
    });
    const result = await response.json();
    if (!response.ok || !result.ok) {
      throw new Error(result.error || "User auth request failed");
    }
    return result;
  }

  async function loadUserSession() {
    const result = await authRequest("", null);
    state.user = result.user || null;
  }

  function firebaseReady() {
    return Boolean(window.isFirebaseConfigured && window.firebase && window.firebase.firestore);
  }

  function db() {
    if (!firebaseReady()) return null;
    if (!firestoreDb) {
      if (!window.firebase.apps.length) {
        window.firebase.initializeApp(window.firebaseConfig);
      }
      firestoreDb = window.firebase.firestore();
    }
    return firestoreDb;
  }

  async function getCollection(name) {
    const snap = await db().collection(name).get();
    return snap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
  }

  async function seedFirebaseIfEmpty() {
    const database = db();
    const [roomsSnap, slotsSnap] = await Promise.all([
      database.collection("rooms").limit(1).get(),
      database.collection("slots").limit(1).get()
    ]);

    const writes = [];
    if (roomsSnap.empty) {
      defaultRooms.forEach((room) => writes.push(database.collection("rooms").doc(room.id).set(room)));
    }
    if (slotsSnap.empty) {
      defaultSlots.forEach((slot) => writes.push(database.collection("slots").doc(slot.id).set(slot)));
    }
    await Promise.all(writes);
  }

  async function readDb() {
    try {
      return await readMysqlDb();
    } catch {
      state.dataSource = "local";
    }

    if (firebaseReady()) {
      await seedFirebaseIfEmpty();
      const [rooms, slots, bookings] = await Promise.all([
        getCollection("rooms"),
        getCollection("slots"),
        getCollection("bookings")
      ]);
      return {
        rooms: rooms.length ? rooms : defaultRooms,
        slots: slots.length ? slots : defaultSlots,
        bookings
      };
    }

    const saved = localStorage.getItem(storeKey);
    if (!saved) {
      const db = { rooms: defaultRooms, slots: defaultSlots, bookings: [] };
      localStorage.setItem(storeKey, JSON.stringify(db));
      return db;
    }

    try {
      const db = JSON.parse(saved);
      if (!Array.isArray(db.rooms) || !db.rooms.some((room) => room.id === "pc-desk")) {
        const fresh = { rooms: defaultRooms, slots: defaultSlots, bookings: Array.isArray(db.bookings) ? db.bookings : [] };
        localStorage.setItem(storeKey, JSON.stringify(fresh));
        return fresh;
      }
      return db;
    } catch {
      const fresh = { rooms: defaultRooms, slots: defaultSlots, bookings: [] };
      localStorage.setItem(storeKey, JSON.stringify(fresh));
      return fresh;
    }
  }

  function saveDb() {
    localStorage.setItem(storeKey, JSON.stringify({
      rooms: state.rooms,
      slots: state.slots,
      bookings: state.bookings
    }));
  }

  async function saveBooking(booking) {
    if (state.dataSource === "mysql") {
      await mysqlRequest("booking", booking);
      return;
    }

    if (firebaseReady()) {
      await db().collection("bookings").doc(booking.id).set(booking);
      return;
    }
    state.bookings.push(booking);
    saveDb();
  }

  async function saveUserPayment(id, phone, paymentMethod, paymentReference) {
    if (state.dataSource === "mysql") {
      await mysqlRequest("user_payment", { id, phone, paymentMethod, paymentReference });
      return;
    }

    const patch = { paymentMethod, paymentReference, paymentStatus: "pending" };
    if (firebaseReady()) {
      await db().collection("bookings").doc(id).update(patch);
      return;
    }
    state.bookings = state.bookings.map((booking) => booking.id === id ? { ...booking, ...patch } : booking);
    saveDb();
  }

  function setMessage(text, type) {
    const message = $("bookingMessage");
    message.textContent = text;
    message.className = `notice ${type || ""}`;
    message.hidden = false;
  }

  function renderUserSession() {
    const card = $("userSessionCard");
    const logoutButton = $("logoutUserBtn");
    $("submitBooking").disabled = !state.user;
    if (state.user) {
      $("userName").value = state.user.fullName || "";
      $("phone").value = state.user.phone || "";
      $("email").value = state.user.email || "";
      $("userLocation").value = state.user.location || "";
      card.className = "notice good";
      card.innerHTML = `Logged in as <strong>${state.user.fullName}</strong> from <strong>${state.user.location}</strong>. Bookings and receipts will be linked to this account.`;
      logoutButton.hidden = false;
      return;
    }

    $("userName").value = "";
    $("phone").value = "";
    $("email").value = "";
    $("userLocation").value = "";
    card.className = "notice bad";
    card.innerHTML = `Please login from <a href="userauth.php">User Access</a> before creating bookings.`;
    logoutButton.hidden = true;
  }

  function bookingBlocksSlot(booking) {
    return !["rejected", "cancelled"].includes(String(booking.status || "").toLowerCase());
  }

  function selectedRoom() {
    return state.rooms.find((room) => room.id === $("roomSelect").value) || state.rooms[0];
  }

  function selectedSlot() {
    return state.slots.find((slot) => slot.id === state.selectedSlotId) || state.slots[0];
  }

  function activeBookingsFor(roomId, slotId, date) {
    return state.occupancyBookings.filter((booking) =>
      booking.roomId === roomId &&
      booking.slotId === slotId &&
      booking.date === date &&
      bookingBlocksSlot(booking)
    );
  }

  function seatLabel(room, index) {
    return `${room.seatPrefix || "S"}${index}`;
  }

  function renderSummary() {
    $("roomCount").textContent = state.rooms.length;
    $("slotCount").textContent = state.slots.length;
    $("todayCount").textContent = state.occupancyBookings.filter((booking) => booking.date === todayIso() && bookingBlocksSlot(booking)).length;
    $("dbMode").textContent = state.dataSource === "mysql" ? "XAMPP MySQL connected" : firebaseReady() ? "Firebase connected" : "Local backup database";
    const room = selectedRoom();
    if ($("paymentAmount") && room) $("paymentAmount").textContent = Number(room.price || 0).toString();
  }

  function renderRooms() {
    $("roomSelect").innerHTML = state.rooms.map((room) =>
      `<option value="${room.id}">${room.name} - ${room.type} - Rs.${room.price}</option>`
    ).join("");
  }

  function renderSlots() {
    const room = selectedRoom();
    const date = $("bookingDate").value;
    $("slotGrid").innerHTML = state.slots.map((slot) => {
      const used = activeBookingsFor(room.id, slot.id, date).length;
      const left = Math.max(Number(room.capacity) - used, 0);
      const pressed = state.selectedSlotId === slot.id;
      return `
        <button class="slot-card" type="button" data-slot-id="${slot.id}" aria-pressed="${pressed}" ${left === 0 ? "disabled" : ""}>
          <strong>${slot.label}</strong>
          <span>${slot.start} - ${slot.end}</span>
          <span>${left} left</span>
        </button>
      `;
    }).join("");
  }

  function renderSeatMap() {
    const room = selectedRoom();
    const slot = selectedSlot();
    const date = $("bookingDate").value;
    const bookedSeats = new Set(activeBookingsFor(room.id, slot.id, date).map((booking) => booking.seatId));
    const isBoardRoom = room.id === "board-room";

    $("seatMap").className = `seat-map ${isBoardRoom ? "board" : ""}`;
    $("seatMap").innerHTML = Array.from({ length: Number(room.capacity) }, (_, index) => {
      const label = seatLabel(room, index + 1);
      const booked = bookedSeats.has(label);
      const selected = state.selectedSeatId === label;
      const title = isBoardRoom ? `Board Room ${index + 1}` : label;
      return `
        <button class="seat" type="button" data-seat-id="${label}" aria-pressed="${selected}" ${booked ? "disabled" : ""}>
          ${title}
        </button>
      `;
    }).join("");
  }

  function renderBookings() {
    if (!state.user) {
      $("bookingList").innerHTML = `<div class="notice">Login to view your bookings, payment status, and receipt token.</div>`;
      return;
    }
    const phone = state.user ? state.user.phone : $("phone").value.trim();
    const bookings = state.bookings
      .filter((booking) => !phone || booking.phone === phone)
      .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")))
      .slice(0, 8);

    $("bookingList").innerHTML = bookings.length ? bookings.map((booking) => {
      const canPay = booking.status === "approved" && !["paid", "refunded"].includes(String(booking.paymentStatus || "unpaid"));
      const receiptButton = booking.paymentStatus === "paid" && booking.receiptToken ? `
        <button class="button secondary" type="button" data-receipt-id="${booking.id}">
          <i class="fa-solid fa-receipt"></i> View Receipt Token
        </button>
      ` : "";
      const paymentBox = canPay ? `
        <form class="payment-box" data-payment-form="${booking.id}">
          <div class="field">
            <label for="method-${booking.id}">Payment Method</label>
            <select id="method-${booking.id}" name="paymentMethod" required>
              <option value="upi">UPI</option>
              <option value="card">Card</option>
              <option value="bank">Bank Transfer</option>
              <option value="cash">Cash at Desk</option>
            </select>
          </div>
          <div class="field">
            <label for="reference-${booking.id}">Payment Reference</label>
            <input id="reference-${booking.id}" name="paymentReference" required placeholder="UPI ref / receipt no. / transaction id">
          </div>
          <button class="button" type="submit"><i class="fa-solid fa-indian-rupee-sign"></i> Submit Payment for Checking</button>
        </form>
      ` : "";

      return `
      <article class="item">
        <div class="item-head">
          <div>
            <h3>${booking.roomName} - ${booking.seatLabel}</h3>
            <div class="item-meta">${booking.date} | ${booking.slotLabel} | ${booking.userName} | ${booking.phone}</div>
            <div class="item-meta">Payment: Rs.${booking.amount || 0} | ${booking.paymentMethod || "cash"} | ${booking.paymentStatus || "unpaid"}${booking.receiptToken ? ` | Token ${booking.receiptToken}` : ""}</div>
          </div>
          <span class="badge ${booking.status}">${booking.status}</span>
        </div>
        ${booking.status === "approved" && booking.paymentStatus !== "paid" ? `<div class="notice">Approved amount: Rs.${booking.amount || 0}. Submit payment details here; admin will check and mark it paid.</div>` : ""}
        ${booking.paymentStatus === "paid" ? `<div class="notice good">Payment verified by admin. Token: <strong>${booking.receiptToken || "generating"}</strong>.</div>` : ""}
        ${paymentBox}
        ${receiptButton}
      </article>
    `;
    }).join("") : `<div class="notice">Your booking requests will appear here after submission.</div>`;
  }

  function renderAll() {
    renderSummary();
    renderRooms();
    renderSlots();
    renderSeatMap();
    renderBookings();
  }

  async function loadData() {
    await loadUserSession();
    const databaseData = await readDb();
    state.rooms = databaseData.rooms;
    state.slots = databaseData.slots;
    state.bookings = databaseData.myBookings || databaseData.bookings || [];
    state.occupancyBookings = databaseData.bookings || [];
    if (requestedBooking.has("date")) $("bookingDate").value = requestedBooking.get("date");
    if (requestedBooking.has("room") && state.rooms.some(room => room.id === requestedBooking.get("room"))) $("roomSelect").value = requestedBooking.get("room");
    if (requestedBooking.has("slot") && state.slots.some(slot => slot.id === requestedBooking.get("slot"))) state.selectedSlotId = requestedBooking.get("slot");
    if (!state.selectedSlotId && state.slots[0]) state.selectedSlotId = state.slots[0].id;
    renderUserSession();
    renderAll();
    if (requestedBooking.has("seat")) {
      const seat = requestedBooking.get("seat");
      const button = Array.from(document.querySelectorAll("[data-seat-id]")).find(item => item.dataset.seatId === seat && !item.disabled);
      if (button) { state.selectedSeatId = seat; renderSeatMap(); }
    }
  }

  async function submitBooking(event) {
    event.preventDefault();
    if (!state.user) {
      setMessage("Please login first to create booking request.", "bad");
      return;
    }
    const room = selectedRoom();
    const slot = selectedSlot();

    if (!state.selectedSeatId) {
      setMessage("Please select one available desk or board room.", "bad");
      return;
    }

    const date = $("bookingDate").value;
    const alreadyBooked = activeBookingsFor(room.id, slot.id, date).some((booking) => booking.seatId === state.selectedSeatId);
    if (alreadyBooked) {
      setMessage("This selected desk is already booked. Please choose another.", "bad");
      loadData();
      return;
    }

    const booking = {
      id: `booking-${Date.now()}`,
      userName: state.user.fullName,
      phone: state.user.phone,
      email: state.user.email,
      location: state.user.location,
      roomId: room.id,
      roomName: room.name,
      slotId: slot.id,
      slotLabel: slot.label,
      seatId: state.selectedSeatId,
      seatLabel: state.selectedSeatId,
      date,
      notes: $("notes").value.trim(),
      amount: Number(room.price || 0),
      paymentMethod: $("paymentMethod").value,
      paymentReference: $("paymentReference").value.trim(),
      paymentStatus: "unpaid",
      status: "pending",
      source: "online",
      createdAt: new Date().toISOString()
    };

    await saveBooking(booking);
    setMessage("Booking request sent. Admin can approve it from dashboard.", "good");
    $("bookingForm").reset();
    $("bookingDate").value = todayIso();
    state.selectedSeatId = "";
    await loadData();
  }

  document.addEventListener("click", (event) => {
    const slotButton = event.target.closest("[data-slot-id]");
    if (slotButton) {
      state.selectedSlotId = slotButton.dataset.slotId;
      state.selectedSeatId = "";
      renderSlots();
      renderSeatMap();
      return;
    }

    const seatButton = event.target.closest("[data-seat-id]");
    if (seatButton) {
      state.selectedSeatId = seatButton.dataset.seatId;
      renderSeatMap();
      return;
    }

    const receiptButton = event.target.closest("[data-receipt-id]");
    if (receiptButton) {
      viewReceipt(receiptButton.dataset.receiptId);
    }
  });

  document.addEventListener("submit", async (event) => {
    const paymentForm = event.target.closest("[data-payment-form]");
    if (!paymentForm) return;

    event.preventDefault();
    const bookingId = paymentForm.dataset.paymentForm;
    const booking = state.bookings.find((item) => item.id === bookingId);
    if (!booking) {
      setMessage("Booking not found. Please refresh and try again.", "bad");
      return;
    }

    const formData = new FormData(paymentForm);
    const paymentMethod = String(formData.get("paymentMethod") || "upi");
    const paymentReference = String(formData.get("paymentReference") || "").trim();
    if (!paymentReference) {
      setMessage("Please enter payment reference number.", "bad");
      return;
    }

    await saveUserPayment(bookingId, booking.phone, paymentMethod, paymentReference);
    setMessage("Payment details submitted. Admin will check and mark it paid.", "good");
    await loadData();
  });

  async function viewReceipt(bookingId) {
    try {
      const result = await mysqlRequest("receipt", { id: bookingId });
      const receipt = result.receipt;
      alert(
        `Receipt Token: ${receipt.receiptToken}\n` +
        `Student: ${receipt.userName}\n` +
        `Location: ${receipt.location || ""}\n` +
        `Desk: ${receipt.roomName} - ${receipt.seatLabel}\n` +
        `Date: ${receipt.bookingDate}\n` +
        `Slot: ${receipt.slotLabel}\n` +
        `Amount: Rs.${receipt.amount}\n` +
        `Payment: ${receipt.paymentMethod} / ${receipt.paymentReference || "no reference"}\n` +
        `Paid At: ${receipt.paidAt || ""}`
      );
    } catch (error) {
      setMessage(error.message, "bad");
    }
  }

  $("bookingDate").value = todayIso();
  $("bookingForm").addEventListener("submit", submitBooking);
  $("roomSelect").addEventListener("change", () => {
    state.selectedSeatId = "";
    renderSlots();
    renderSeatMap();
  });
  $("bookingDate").addEventListener("change", () => {
    state.selectedSeatId = "";
    renderSlots();
    renderSeatMap();
  });
  $("refreshBtn").addEventListener("click", () => loadData());
  $("logoutUserBtn").addEventListener("click", async () => {
    try {
      await authRequest("logout", {});
    } catch {
      // Keep client flow moving even if logout request fails.
    }
    state.user = null;
    state.bookings = [];
    renderUserSession();
    renderBookings();
    setMessage("User logged out.", "good");
  });
  loadData().catch((error) => {
    setMessage(`Database connection error: ${error.message}`, "bad");
  });
})();
