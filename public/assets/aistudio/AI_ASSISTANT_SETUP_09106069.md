# Study assistant and booking insights

This is an additive integration for the existing PHP, MySQL, and Apache app. The first page keeps its existing markup and adds a floating assistant; the existing user booking page remains responsible for confirming the selected seat. The admin dashboard adds demand, occupancy, payment, and offer controls.

## What is included

- The landing page assistant gives a starter study plan and handles to-do/time-management requests. Seat queries read active rooms, time slots, bookings, and current offers from MySQL, then list available seat/time combinations ordered by discounted price.
- “Continue” opens the existing booking page with the suggested date, room, slot, and seat selected. The student must still sign in and submit the booking through the existing booking flow.
- Admin analytics are available only to the existing PHP admin session. They summarize today’s requests, historic seat/time popularity, booking statuses, and payments marked paid. Admins can create and remove dated, room/time-specific offers.
- The assistant is a grounded rule-based starter, not a connected generative AI service. No external AI provider or API key is configured. The supplied master prompt can be applied when provided; keep provider credentials on the server if an AI service is later connected.

## Apache/MySQL setup

1. Copy the added files into the same project root and `api/` directory served by Apache.
2. Set the MySQL host, database, username, and password in `api/db.php` for the Linux installation. The current default (`root` with an empty password) is for a local XAMPP development setup; use a dedicated database user on a Linux server.
3. Visit the site through Apache/PHP (for example `http://localhost/elite-study-room/firstpageweb.html`), not by opening the HTML file directly. Sign in to the admin dashboard and open the analytics section.
4. `api/assistant_api.php` creates the `seat_offers` table when first requested. Existing rooms, slots, bookings, and payment columns are reused. Offers are optional and initially empty.

## Payment behavior

The project already collects a payment method and reference after booking approval, and the admin can verify payment and issue the receipt token. This extension keeps that workflow. It does not add a payment gateway or process card/UPI payments itself. A real gateway needs a selected provider, server-side credentials, signed webhook verification, and a checkout flow; never treat a browser-submitted transaction reference as proof of payment.

## Analytics meaning

Seat and time popularity count booking records whose status is not rejected or cancelled. “Paid revenue” includes only records whose payment status is `paid`. Capacity remaining is a rough today-level indicator because the existing inventory has no per-seat operating calendar; inspect time-slot demand alongside it. Analytics describe recorded bookings, not physical live occupancy or walk-in crowd counts.

The offer discount changes the assistant’s displayed recommendation price. Existing booking totals remain the room’s configured price until a discount rule is added to the server-side booking price calculation and approval process.
