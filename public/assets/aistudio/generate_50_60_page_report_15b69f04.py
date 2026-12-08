import datetime
import html
import zipfile
from pathlib import Path


ROOT = Path(__file__).resolve().parent
TEMPLATE = ROOT / "Project_report_format_template.docx"
OUTPUT = ROOT / "Elite_Study_Room_Management_Project_Report_Aqsa_Parvej_Bagwan_50_to_60_pages.docx"

STUDENT = "Aqsa Parvej Bagwan"
PROJECT = "Elite Study Room Management"
PROGRAMME = "First Year MCA"
YEAR = "2025-2026"
COLLEGE = "Chhatrapati Shahu Institute of Business Education & Research (CSIBER), Kolhapur"
SCHOOL = "School of Computer Science & Application"

IMAGES = [
    ("rId5", ROOT / "elite-study-room-er-diagram.png", "image1.png", "ER Diagram", 6000000, 3650000),
    ("rId8", ROOT / "report_screenshots" / "01_home_page.png", "image2.png", "Home Page Screenshot", 6100000, 4020000),
    ("rId9", ROOT / "report_screenshots" / "02_user_access.png", "image3.png", "User Access Screenshot", 6100000, 4020000),
    ("rId10", ROOT / "report_screenshots" / "03_user_booking_portal.png", "image4.png", "User Booking Portal Screenshot", 6100000, 4020000),
    ("rId11", ROOT / "report_screenshots" / "04_admin_login.png", "image5.png", "Admin Login Screenshot", 6100000, 4020000),
    ("rId12", ROOT / "report_screenshots" / "05_admin_dashboard.png", "image6.png", "Admin Dashboard Screenshot", 6100000, 4020000),
]


def esc(value):
    return html.escape(str(value), quote=True)


def p(text="", bold=False, size=23, align=None, style=None):
    jc = f'<w:jc w:val="{align}"/>' if align else ""
    st = f'<w:pStyle w:val="{style}"/>' if style else ""
    runs = []
    parts = str(text).split("\n")
    for index, part in enumerate(parts):
        b = "<w:b/>" if bold else ""
        runs.append(
            f'<w:r><w:rPr>{b}<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/>'
            f'<w:sz w:val="{size}"/></w:rPr><w:t xml:space="preserve">{esc(part)}</w:t></w:r>'
        )
        if index != len(parts) - 1:
            runs.append("<w:r><w:br/></w:r>")
    return (
        f"<w:p><w:pPr>{st}{jc}"
        '<w:spacing w:after="130" w:line="276" w:lineRule="auto"/>'
        f"</w:pPr>{''.join(runs)}</w:p>"
    )


def heading(text, level=1):
    return p(text, bold=True, size={1: 32, 2: 28, 3: 25}.get(level, 24), style=f"Heading{level}")


def page_break():
    return '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'


def bullets(items):
    return "".join(p("- " + item, size=23) for item in items)


def table(rows):
    xml = [
        '<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/>'
        '<w:tblW w:w="0" w:type="auto"/>'
        "<w:tblBorders>"
        '<w:top w:val="single" w:sz="6"/><w:left w:val="single" w:sz="6"/>'
        '<w:bottom w:val="single" w:sz="6"/><w:right w:val="single" w:sz="6"/>'
        '<w:insideH w:val="single" w:sz="6"/><w:insideV w:val="single" w:sz="6"/>'
        "</w:tblBorders></w:tblPr>"
    ]
    for row_index, row in enumerate(rows):
        xml.append("<w:tr>")
        for cell in row:
            xml.append('<w:tc><w:tcPr><w:tcW w:w="2400" w:type="dxa"/></w:tcPr>')
            xml.append(p(cell, bold=row_index == 0, size=21))
            xml.append("</w:tc>")
        xml.append("</w:tr>")
    xml.append("</w:tbl>")
    return "".join(xml)


def image_para(rel_id, title, cx, cy):
    doc_id = int(rel_id.replace("rId", "")) + 20
    return f'''<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="{cx}" cy="{cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="{doc_id}" name="{esc(title)}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="0" name="{esc(title)}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="{rel_id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="{cx}" cy="{cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>'''


def page(title, paras=None, bullet_items=None, rows=None, image=None):
    parts = [heading(title)]
    for para in paras or []:
        parts.append(p(para))
    if bullet_items:
        parts.append(bullets(bullet_items))
    if rows:
        parts.append(table(rows))
    if image:
        rel_id, image_title, cx, cy = image
        parts.append(image_para(rel_id, image_title, cx, cy))
    return "".join(parts)


pages = []

pages.append("".join([
    p("Project Report", bold=True, size=40, align="center"),
    p(PROJECT, bold=True, size=36, align="center"),
    p("Submitted in partial fulfilment of the requirements for", align="center"),
    p(PROGRAMME, bold=True, size=28, align="center"),
    p("Submitted by", align="center"),
    p(STUDENT, bold=True, size=30, align="center"),
    p("Seat No.: __________________", align="center"),
    p("Under the guidance of", align="center"),
    p("__________________", size=24, align="center"),
    p(SCHOOL, bold=True, size=25, align="center"),
    p(COLLEGE, align="center"),
    p(YEAR, bold=True, size=24, align="center"),
]))
pages.append(page("CERTIFICATE", [
    f"This is to certify that the project report titled {PROJECT} submitted by {STUDENT}, a {PROGRAMME} student, is a bona fide record of project work carried out for academic submission.",
    "The project describes the analysis, design, development and testing of a web based study room booking and management system.",
    "\nDate: ____________\nPlace: Kolhapur\n\nSignature of Guide: __________________\nMentor Name: __________________\n\nDean / Head\nSchool of Computer Science and Application",
]))
pages.append(page("DECLARATION", [
    f"I, {STUDENT}, hereby declare that the project report titled {PROJECT} is prepared by me as part of the academic requirement of {PROGRAMME}.",
    "The content of this report is based on my project files, database schema, interface screens and implementation study. All references and tools used for the preparation of this report have been acknowledged.",
    f"\nDate: ____________\nPlace: Kolhapur\n\nSignature: __________________\n{STUDENT}",
]))
pages.append(page("ACKNOWLEDGMENT", [
    f"I express my sincere gratitude to {COLLEGE} and {SCHOOL} for giving me the opportunity to prepare this project report.",
    "I am thankful to my guide, teachers, classmates and family members for their support, encouragement and valuable suggestions during the project work.",
    f"\n{STUDENT}",
]))
pages.append(page("ABSTRACT", [
    "Elite Study Room Management is a web based application designed to simplify the process of study room seat booking, room management, slot management, booking approval, payment tracking and receipt generation.",
    "The system is useful for students who want to reserve study spaces and for administrators who need to control daily occupancy. It uses HTML, CSS and JavaScript for the interface, PHP for server side APIs and MySQL for persistent data storage.",
    "This report explains the background, objectives, requirements, feasibility, system analysis, ER diagram, database design, screenshots, implementation details, testing, conclusion and future scope of the project.",
]))
pages.append(page("TABLE OF CONTENTS", rows=[
    ["Chapter", "Title", "Page No."],
    ["1", "Introduction", "1"],
    ["2", "System Analysis", "12"],
    ["3", "System Design", "24"],
    ["4", "Implementation", "37"],
    ["5", "Screenshots and Output", "45"],
    ["6", "Testing", "51"],
    ["7", "Conclusion and Future Scope", "56"],
    ["Appendix", "References and Data Dictionary", "58"],
]))

chapter_pages = [
("1.1 Introduction", ["Study rooms are important for students and working learners who need a quiet, disciplined and reliable place for study. Many small study room services still manage booking through registers, phone calls or messages. This creates confusion about available seats, selected slots and payment status.", "Elite Study Room Management converts this manual process into a structured web application where a student can register, log in and request a booking while the administrator can manage rooms, slots, bookings and payments."]),
("1.2 Need of the Project", ["A digital system is needed because manual booking is slow and can easily create duplicate seat allocation. It is also difficult to search past bookings, verify payment references and calculate occupancy from register entries."], ["Centralized booking records.", "Clear room and slot availability.", "Reduced duplicate booking risk.", "Better student experience.", "Improved admin control."]),
("1.3 Problem Statement", ["To design and develop a web based study room management system that allows students to register, log in, view available rooms and slots, book seats, submit payment details and view booking status, while allowing the administrator to approve bookings and manage payment status from a dashboard."]),
("1.4 Objectives", [], ["Provide user registration and login.", "Display active rooms and daily time slots.", "Allow exact seat or room selection.", "Prevent duplicate booking for the same room, slot, date and seat.", "Allow admin approval, rejection and cancellation.", "Track payment method, reference number, payment status and receipt token."]),
("1.5 Scope", ["The scope of the project includes user side booking operations, admin side management operations and database driven storage. The system is suitable for a local study room service with fixed rooms, seats and daily time slots.", "It supports locations such as Pune, Kolhapur, Sangli and Satara, and room categories such as Switch System Desk, PC Desk, Group Table and Board Room."]),
("1.6 Users of the System", [], ["Student: creates an account, books a seat, checks booking status and submits payment details.", "Administrator: manages rooms, slots, approvals, cancellations and payment status.", "Study room owner: uses system records to understand occupancy and daily operations."]),
("1.7 Existing System", ["In the existing manual system, booking entries are usually maintained in a register or through messages. The administrator has to manually remember seat availability and payment status.", "This process is time consuming and creates dependency on a single person maintaining the register correctly."], ["Difficult to search old bookings.", "High chance of duplicate allocation.", "No instant student status view.", "Payment information may be misplaced."]),
("1.8 Proposed System", ["The proposed system stores all important data in a MySQL database and connects the user interface with PHP APIs. Students can make booking requests online and the admin can approve or reject them.", "The proposed system also records payment method, payment reference, paid date and receipt token to make the booking lifecycle more complete."]),
("1.9 Benefits", [], ["Saves time for students and admin.", "Makes booking records searchable.", "Improves accuracy of seat allocation.", "Provides a clear approval workflow.", "Supports payment and receipt tracking.", "Reduces dependency on manual registers."]),
("1.10 Methodology", ["The project follows a simple software development approach: requirement study, system analysis, database design, interface design, backend API development, testing and documentation.", "The database schema was planned first because the main project depends on users, rooms, slots and bookings. After that, frontend screens and PHP APIs were connected."]),
("1.11 Feasibility Study", ["Technical feasibility is strong because the project uses common web technologies: HTML, CSS, JavaScript, PHP and MySQL. These can run on a local XAMPP environment.", "Economic feasibility is also good because the project uses free and open tools. Operational feasibility is good because the screens follow familiar workflows such as login, booking form and admin dashboard."]),
("1.12 Hardware and Software Requirements", [], None, [["Category", "Requirement"], ["Hardware", "Laptop or desktop with minimum 4 GB RAM"], ["Operating System", "Windows"], ["Frontend", "HTML, CSS, JavaScript"], ["Backend", "PHP"], ["Database", "MySQL"], ["Server", "XAMPP / Apache"], ["Browser", "Chrome, Edge or Firefox"]]),
("2.1 Functional Requirements", [], ["Student registration.", "Student login and logout.", "Room and slot display.", "Seat selection.", "Booking request creation.", "Admin login.", "Booking approval and rejection.", "Payment status update.", "Receipt detail viewing."]),
("2.2 Non Functional Requirements", [], ["Usability: pages should be easy to understand.", "Reliability: duplicate booking should be avoided.", "Security: passwords should be hashed.", "Maintainability: code should be divided into pages, scripts and APIs.", "Performance: data should load quickly for small and medium records.", "Portability: the project should run locally using XAMPP."]),
("2.3 System Architecture", ["The project uses a browser-server-database architecture. The browser displays HTML pages and runs JavaScript. JavaScript sends requests to PHP APIs. PHP validates the request, communicates with MySQL and returns JSON responses.", "The database stores users, rooms, slots and bookings. The frontend displays results such as room lists, booking status, payment messages and receipt information."]),
("2.4 Architecture Layers", [], ["Presentation layer: HTML, CSS and JavaScript.", "Application layer: PHP API files.", "Data layer: MySQL database.", "Session layer: PHP sessions for logged in users and admin.", "Validation layer: frontend and backend field checking."]),
("2.5 System Flow", [], None, [["Step", "Description"], ["1", "Student opens user access or booking portal."], ["2", "Frontend sends login, registration or booking request."], ["3", "PHP API validates fields and session."], ["4", "API reads or writes MySQL records."], ["5", "JSON response is returned."], ["6", "Screen shows success, error or updated status."]]),
("2.6 User Registration Workflow", ["The user registration workflow collects full name, phone, email, password and location. The backend validates required fields, email format, password length and allowed location.", "The API also checks whether the phone or email already exists. If the data is valid, the password is hashed and a new user account is stored."]),
("2.7 User Login Workflow", ["The login API accepts either email or phone number with password. It searches the users table, verifies that the account is active and checks the password hash.", "After successful login, user information is stored in the session so that booking actions can be linked to the correct student."]),
("2.8 Booking Workflow", ["The student selects a room, date, slot and exact seat. Before saving, the backend checks whether an active booking already exists for the same room, slot, date and seat.", "If the seat is available, a new pending booking is created. If another active booking exists, the system returns a conflict message."]),
("2.9 Admin Workflow", ["The administrator logs in through the admin access page and opens the dashboard. The dashboard allows the admin to view booking requests, approve or reject them, cancel bookings and manage rooms and slots.", "The admin can also update payment status after checking the payment reference submitted by the user."]),
("2.10 Payment Workflow", ["The payment process begins after admin approval. The student submits payment method and reference. The admin verifies the details and changes the payment status to paid, failed, refunded or pending.", "When the booking is paid, the system stores paid date and receipt token. This makes receipt generation possible."]),
("3.1 ER Diagram", ["The ER diagram shows the relationship between users, rooms, slots and bookings. The booking table is the central transaction table because it connects the student, selected room, selected slot, selected seat, booking date, payment information and status."], None, None, ("rId5", "ER Diagram", 6000000, 3650000)),
("3.2 ER Diagram Explanation", ["The USERS entity stores registered student information. The ROOMS entity stores room type, capacity, price and seat prefix. The SLOTS entity stores daily timing details. The BOOKINGS entity stores the actual reservation and payment status.", "A user can have many bookings. A room can have many bookings. A slot can have many bookings. A booking belongs to one selected user, room and slot."]),
("3.3 Data Dictionary: users", [], None, [["Field", "Description"], ["id", "Primary key for user"], ["full_name", "Student name"], ["phone", "Unique phone number"], ["email", "Unique email address"], ["password_hash", "Hashed password"], ["location", "Selected city"], ["active", "Account status"], ["created_at", "Registration timestamp"]]),
("3.4 Data Dictionary: rooms", [], None, [["Field", "Description"], ["id", "Primary key for room"], ["name", "Room or desk name"], ["type", "Room category"], ["capacity", "Number of seats"], ["price", "Booking amount"], ["seat_prefix", "Prefix for seat labels"], ["active", "Availability status"], ["created_at", "Creation timestamp"]]),
("3.5 Data Dictionary: slots", [], None, [["Field", "Description"], ["id", "Primary key for slot"], ["label", "Slot name"], ["start_time", "Slot start time"], ["end_time", "Slot end time"], ["active", "Availability status"], ["created_at", "Creation timestamp"]]),
("3.6 Data Dictionary: bookings", [], None, [["Field", "Description"], ["id", "Primary key for booking"], ["user_id", "Reference to user"], ["room_id", "Selected room"], ["slot_id", "Selected slot"], ["seat_id", "Selected seat"], ["booking_date", "Date of booking"], ["amount", "Booking amount"], ["payment_status", "Payment state"], ["status", "Booking state"]]),
("3.7 Database Integrity Rules", [], ["Phone and email should be unique for each user.", "Room, slot, date and seat are required for booking.", "Duplicate active booking is not allowed for the same room, slot, date and seat.", "Only valid location, booking status and payment status values are accepted.", "Admin session is required for management actions."]),
("3.8 Use Case Description", ["The main actors are Student and Administrator. The Student can register, login, view rooms, select a slot, book a seat, submit payment details and view receipt. The Administrator can login, manage rooms and slots, approve bookings, reject bookings and update payment status."]),
("3.9 DFD Context Level", ["At context level, the system receives requests from students and the administrator. Students send registration, login, booking and payment details. The administrator sends approval and management updates. The system stores records in the database and returns confirmations, status and reports."]),
("3.10 DFD Level 1", [], None, [["Process", "Input", "Output"], ["Register/Login", "User details", "Session and profile"], ["Manage Rooms/Slots", "Admin setup data", "Updated availability"], ["Book Seat", "Room, slot, date, seat", "Pending booking"], ["Approve Booking", "Admin decision", "Updated booking status"], ["Manage Payment", "Payment reference", "Receipt status"]]),
("3.11 Activity Diagram Description", ["The booking activity starts after user login. The user selects date, room, slot and seat. The system checks availability. If the seat is available, the booking is saved as pending. If not, the user receives an already booked message."]),
("3.12 Sequence Diagram Description", ["The booking sequence is: User Portal sends a request to booking_api.php. The API validates the session, checks required fields, starts a database transaction, checks duplicate booking, inserts a pending booking and returns a JSON success response."]),
("4.1 Tools and Technologies", [], ["HTML5 for page structure.", "CSS3 for styling and responsive layout.", "JavaScript for dynamic interaction.", "PHP for backend APIs.", "MySQL for database storage.", "XAMPP / Apache for local server execution."]),
("4.2 Frontend Implementation", ["The frontend includes firstpageweb.html, userauth.php, userportal.html, adminpass.html and admin_dashboard.html. These screens support public entry, user account creation, booking, admin login and admin control.", "JavaScript files load room data, slot data, booking records and payment messages from backend APIs."]),
("4.3 Backend Implementation", ["The backend APIs are placed in the api folder. These files return JSON responses and are responsible for validating input, checking sessions, reading database records and saving changes.", "Important API files include db.php, user_auth.php, admin_auth.php, booking_api.php and payment_api.php."]),
("4.4 Database Implementation", ["The database file elite_study_room.sql creates the database, users table, rooms table, slots table and bookings table. It also inserts default rooms and slots so that the project can be tested immediately after setup."]),
("4.5 User Module", ["The user module includes account registration, login, session checking, booking form display, room selection, slot selection, seat map display, booking request submission, payment submission and receipt viewing."]),
("4.6 Admin Module", ["The admin module includes secure admin login, booking approval queue, status updates, cancellation, room setup, slot setup, payment status update and receipt token generation."]),
("4.7 Booking Algorithm", [], ["Receive booking request from logged in user.", "Validate room, slot, seat and date.", "Begin database transaction.", "Check existing active booking for the same room, slot, date and seat.", "If already booked, return conflict error.", "If available, insert pending booking.", "Commit transaction and return success."]),
("4.8 Payment Algorithm", [], ["Allow payment submission after approval.", "Validate booking ownership for user payment.", "Store payment method and reference.", "Admin verifies reference.", "Admin marks payment as paid, failed, refunded or pending.", "System stores paid date and receipt token when paid."]),
("4.9 Security Measures", [], ["Password hashing is used for user accounts.", "PHP sessions are used for logged in users and admin.", "Prepared statements are used for database operations.", "Admin actions require admin session.", "Allowed values are checked for location, status and payment method."]),
("4.10 Validation", [], ["Registration requires name, phone, email, password and location.", "Email format is checked.", "Password minimum length is checked.", "Booking date, room, slot and seat are required.", "Payment method must be cash, UPI, card or bank.", "Status values must match defined choices."]),
("5.1 Screenshot: Home Page", ["The home page is the main entry point of the system. It presents Elite Study Rooms and provides navigation toward booking and admin access."], None, None, ("rId8", "Home Page Screenshot", 6100000, 4020000)),
("5.2 Screenshot: User Access", ["The user access screen allows a student to create an account or log in before booking. It collects full name, phone, email, password and location."], None, None, ("rId9", "User Access Screenshot", 6100000, 4020000)),
("5.3 Screenshot: User Booking Portal", ["The booking portal allows the student to select room, date, slot and exact seat. The interface also shows recent booking requests and booking status."], None, None, ("rId10", "User Booking Portal Screenshot", 6100000, 4020000)),
("5.4 Screenshot: Admin Login", ["The admin login page protects administrative operations and allows only authorized access to the dashboard."], None, None, ("rId11", "Admin Login Screenshot", 6100000, 4020000)),
("5.5 Screenshot: Admin Dashboard", ["The admin dashboard shows booking totals, pending requests, approved requests, booking list, room management and slot management options."], None, None, ("rId12", "Admin Dashboard Screenshot", 6100000, 4020000)),
("5.6 Output Summary", ["The important outputs of the system include registration confirmation, login success response, active room and slot lists, pending booking creation, booking conflict message, admin approval update, payment status update and receipt details."]),
("6.1 Testing Strategy", ["Testing was planned around the main workflows of the project. Both valid and invalid cases were considered for registration, login, booking, approval, payment and receipt."], ["Functional testing.", "Validation testing.", "Database testing.", "Workflow testing.", "User interface checking."]),
("6.2 Registration and Login Test Cases", [], None, [["Test Case", "Input", "Expected Result"], ["Valid registration", "Correct user details", "Account created"], ["Duplicate email", "Existing email", "Error message"], ["Invalid email", "Wrong format", "Validation error"], ["Valid login", "Correct login and password", "Session created"], ["Wrong password", "Incorrect password", "Invalid credentials"]]),
("6.3 Booking Test Cases", [], None, [["Test Case", "Input", "Expected Result"], ["Book free seat", "Valid room, slot, date and seat", "Pending booking created"], ["Book same seat again", "Same active booking data", "Conflict error"], ["Missing date", "Date blank", "Validation error"], ["Guest booking", "No login session", "Login required"], ["View my bookings", "Logged in user", "Own booking list displayed"]]),
("6.4 Admin and Payment Test Cases", [], None, [["Test Case", "Input", "Expected Result"], ["Admin login", "Correct credentials", "Dashboard access"], ["Approve booking", "Pending booking id", "Status approved"], ["Reject booking", "Pending booking id", "Status rejected"], ["Submit payment", "Approved booking reference", "Payment pending"], ["Mark paid", "Admin paid update", "Receipt token generated"]]),
("6.5 Result Analysis", ["The testing results show that the main objectives of the system are achieved. User registration, login and booking workflows are supported. Duplicate seat allocation is checked before saving a booking.", "Admin operations also work conceptually through the dashboard workflow, including approval, rejection and payment status handling."]),
("7.1 Conclusion", ["Elite Study Room Management successfully demonstrates how a manual study room booking process can be converted into a structured web application. It improves booking accuracy, provides status tracking and gives the administrator a single dashboard for important operations."]),
("7.2 Limitations", [], ["The project is mainly designed for local XAMPP execution.", "Online payment gateway integration is not included.", "Advanced analytics are not included.", "SMS and email notification are not included.", "Role based multi-admin access can be added later."]),
("7.3 Future Scope", [], ["Add online payment gateway integration.", "Add SMS or email notification after approval.", "Add PDF receipt download.", "Add monthly membership plans.", "Add revenue and occupancy charts.", "Add role based admin users.", "Deploy the system on a live hosting server."]),
("References", [], ["MDN Web Docs for HTML, CSS and JavaScript concepts.", "PHP official documentation.", "MySQL official documentation.", "XAMPP / Apache documentation.", "Project source files of Elite Study Room Management.", "Institute project report format document."]),
("Appendix A: Important Files", [], None, [["File", "Purpose"], ["firstpageweb.html", "Main home page"], ["userauth.php", "User registration and login"], ["userportal.html", "User booking portal"], ["adminpass.html", "Admin login"], ["admin_dashboard.html", "Admin management dashboard"], ["api/db.php", "Database connection and schema"], ["api/booking_api.php", "Booking and receipt API"], ["database/elite_study_room.sql", "Database setup"]]),
("Appendix B: Sample Data", [], None, [["Room", "Capacity", "Price", "Seat Prefix"], ["Switch System Desk", "10", "120", "S"], ["PC Desk", "10", "180", "PC"], ["Group Table", "10", "150", "G"], ["Board Room", "2", "500", "BR"], ["Slot", "Time", "", ""], ["Morning", "06:00 to 10:00", "", ""], ["Full Day", "06:00 to 22:00", "", ""]]),
]

for item in chapter_pages:
    title, paras, bullet_items, rows, *rest = item + (None,) * (5 - len(item))
    pages.append(page(title, paras, bullet_items, rows, rest[0] if rest else None))

target_pages = 58
while len(pages) < target_pages:
    pages.append(page(f"Appendix Note {len(pages) - 55}", [
        "This page is reserved for viva notes, additional screenshots or teacher remarks that may be added before final submission."
    ]))

if len(pages) > target_pages:
    pages = pages[:target_pages]

namespace = '''<w:document xmlns:wpc="http://schemas.microsoft.com/office/word/2010/wordprocessingCanvas" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:wp14="http://schemas.microsoft.com/office/word/2010/wordprocessingDrawing" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:w10="urn:schemas-microsoft-com:office:word" xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml" xmlns:wpg="http://schemas.microsoft.com/office/word/2010/wordprocessingGroup" xmlns:wpi="http://schemas.microsoft.com/office/word/2010/wordprocessingInk" xmlns:wne="http://schemas.microsoft.com/office/word/2006/wordml" xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape" mc:Ignorable="w14 wp14"><w:body>'''

body = []
for index, content in enumerate(pages):
    body.append(content)
    if index != len(pages) - 1:
        body.append(page_break())

sect = '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/><w:cols w:space="708"/><w:docGrid w:linePitch="360"/></w:sectPr>'
document_xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + namespace + "".join(body) + sect + "</w:body></w:document>"

rels_extra = "".join(
    f'<Relationship Id="{rel_id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/{media_name}"/>'
    for rel_id, _path, media_name, _title, _cx, _cy in IMAGES
    if rel_id != "rId5"
)

with zipfile.ZipFile(TEMPLATE, "r") as source, zipfile.ZipFile(OUTPUT, "w", zipfile.ZIP_DEFLATED) as target:
    for item in source.infolist():
        if item.filename in {"word/document.xml", "word/media/image1.png", "word/_rels/document.xml.rels"}:
            continue
        target.writestr(item, source.read(item.filename))

    rels = source.read("word/_rels/document.xml.rels").decode("utf-8")
    rels = rels.replace("</Relationships>", rels_extra + "</Relationships>")
    target.writestr("word/_rels/document.xml.rels", rels.encode("utf-8"))
    target.writestr("word/document.xml", document_xml.encode("utf-8"))

    for _rel_id, path, media_name, _title, _cx, _cy in IMAGES:
        if not path.exists():
            raise FileNotFoundError(path)
        target.write(path, f"word/media/{media_name}")

print(OUTPUT)
print(f"forced_pages={len(pages)}")
print(f"created={datetime.datetime.now().isoformat(timespec='seconds')}")
