// PARENT SCREEN
(function () {

    const termSelect = document.getElementById("parent-term");
    const hintText = document.getElementById("parent-hint");
    const errorText = document.getElementById("children-error");
    const resultsBox = document.getElementById("children-results");
    const printArea = document.getElementById("print-area");

    let terms = [];

    function authHeaders() {
        return {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + sessionStorage.getItem("token")
        };
    }

    async function request(path) {

        try {
            const response = await fetch(API_URL + path, { headers: authHeaders() });
            const data = await response.json();

            return { ok: response.ok, data: data };

        } catch (error) {
            errorText.textContent = "Cannot reach the server. Check your internet and try again.";
            return null;
        }

    }

    function money(n) {
        return "GH\u20B5 " + Number(n).toLocaleString("en-GH", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });
    }

    function ordinal(n) {

        const lastTwo = n % 100;

        if (lastTwo >= 11 && lastTwo <= 13) {
            return n + "th";
        }

        return n + ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th");

    }

    function formatDate(value) {

        const date = new Date(value + "T00:00:00");

        if (Number.isNaN(date.getTime())) {
            return value;
        }

        return date.toLocaleDateString(undefined, { dateStyle: "medium" });

    }

    // Makes long text wrap inside its box instead of running past it
    function wrapLongText(element) {
        element.style.overflowWrap = "anywhere";
        element.style.wordBreak = "break-word";
        element.style.minWidth = "0";
    }

    function el(tag, text, className, style) {

        const element = document.createElement(tag);

        if (text !== undefined && text !== null) {
            element.textContent = text;
        }

        if (className) {
            element.className = className;
        }

        if (style) {
            Object.assign(element.style, style);
        }

        return element;

    }

    function makeTable(headers, rows) {

        const wrap = el("div", null, "border border-zinc-200 rounded-xl overflow-hidden", { overflowX: "auto" });

        const table = el("table", null, "w-full border-collapse text-sm");

        const head = document.createElement("tr");
        head.className = "bg-zinc-50 border-b border-zinc-200";

        headers.forEach((title) => {
            head.appendChild(el("th", title, "text-left px-3 py-2.5 font-semibold text-zinc-700"));
        });

        table.appendChild(head);

        rows.forEach((cells) => {

            const row = document.createElement("tr");
            row.className = "border-b border-zinc-100 last:border-b-0";

            cells.forEach((value, idx) => {
                row.appendChild(el("td", value, idx === 0 ? "px-3 py-2.5 font-medium text-zinc-900" : "px-3 py-2.5 text-zinc-700"));
            });

            table.appendChild(row);

        });

        wrap.appendChild(table);

        return wrap;

    }

    //The report card on screen

    function renderReport(report) {

        const box = document.createElement("div");

        const s = report.student;

        const rows = s.subjects.map((r) => [
            r.subject_name,
            r.class_score === null ? "-" : String(r.class_score),
            r.exam_score === null ? "-" : String(r.exam_score),
            r.total === null ? "-" : String(r.total),
            r.grade || "-",
            r.remark || ""
        ]);

        box.appendChild(makeTable(
            ["Subject", "Class score (" + report.maxClass + ")", "Exam score (" + report.maxExam + ")", "Total (100)", "Grade", "Remark"],
            rows
        ));

        const summary = el("div", null, "flex flex-wrap gap-4 justify-between items-center bg-zinc-50 border border-zinc-200 rounded-xl px-4 py-3 mt-3 text-sm font-semibold text-zinc-900");

        summary.appendChild(el("span", "Total marks: " + (s.total_marks === null ? "-" : s.total_marks)));
        summary.appendChild(el("span", "Average: " + (s.average === null ? "-" : s.average)));
        summary.appendChild(el("span", "Position: " + (s.position === null ? "-" : ordinal(s.position) + " of " + report.classSize)));
        const att = s.attendance;
        summary.appendChild(el("span", "Attendance: " + (att && att.total > 0 ? att.present + " / " + att.total + " days" : "-")));
        const att = s.attendance;
        summary.appendChild(el("span", "Attendance: " + (att && att.total > 0 ? att.present + " / " + att.total + " days" : "-")));

        box.appendChild(summary);

        const printBtn = el(
            "button", "Print report card",
            "border border-zinc-300 rounded-lg py-2 px-4 hover:bg-zinc-100 bg-white font-semibold text-sm text-emerald-800 mt-3 transition-colors"
        );

        printBtn.type = "button";
        printBtn.addEventListener("click", () => printReport(report));

        box.appendChild(printBtn);

        return box;

    }

    //Printing
    // Only the report card shows when printing. Everything else is hidden.
    function addPrintStyles() {

        const style = document.createElement("style");

        style.textContent = `
            #print-area { display: none; }

            @media print {
                body > *:not(#print-area) { display: none !important; }
                #print-area { display: block !important; }
            }

            .report-card {
                font-family: Arial, Helvetica, sans-serif;
                color: #000;
                background: #fff;
                border: 2px solid #000;
                padding: 24px;
                margin: 0;
            }
            .report-card h1 { font-size: 22px; text-align: center; margin: 0; }
            .report-card h2 { font-size: 15px; text-align: center; margin: 4px 0 16px; font-weight: normal; }
            .report-card .who { display: flex; justify-content: space-between; font-size: 14px; margin-bottom: 8px; }
            .report-card table { width: 100%; border-collapse: collapse; margin: 8px 0; font-size: 13px; }
            .report-card th, .report-card td { border: 1px solid #000; padding: 5px 7px; text-align: left; }
            .report-card .num { text-align: center; }
            .report-card .summary { display: flex; justify-content: space-between; font-weight: bold; font-size: 14px; margin-top: 10px; }
            .report-card .printed { font-size: 11px; margin-top: 16px; color: #444; }
        `;

        document.head.appendChild(style);

    }

    function buildPrintCard(report) {

        const s = report.student;

        const card = el("div", null, "report-card");

        if (report.schoolBadge) {
            const logo = document.createElement("img");
            logo.src = report.schoolBadge;
            logo.alt = report.schoolName + " badge";
            logo.style.display = "block";
            logo.style.width = "56px";
            logo.style.height = "56px";
            logo.style.objectFit = "contain";
            logo.style.margin = "0 auto 6px";
            card.appendChild(logo);
        }

        card.appendChild(el("h1", report.schoolName));
        card.appendChild(el("h2", "Report card · " + report.termLabel));

        const who = el("div", null, "who");
        who.appendChild(el("span", "Student: " + s.student_name));
        who.appendChild(el("span", "Class: " + report.className + (s.section ? " · " + s.section : "")));
        card.appendChild(who);

        const table = document.createElement("table");

        const head = document.createElement("tr");

        ["Subject", "Class score (" + report.maxClass + ")", "Exam score (" + report.maxExam + ")", "Total (100)", "Grade", "Remark"].forEach((title, index) => {
            head.appendChild(el("th", title, index >= 1 && index <= 4 ? "num" : ""));
        });

        table.appendChild(head);

        s.subjects.forEach((r) => {

            const row = document.createElement("tr");

            row.appendChild(el("td", r.subject_name));
            row.appendChild(el("td", r.class_score === null ? "-" : String(r.class_score), "num"));
            row.appendChild(el("td", r.exam_score === null ? "-" : String(r.exam_score), "num"));
            row.appendChild(el("td", r.total === null ? "-" : String(r.total), "num"));
            row.appendChild(el("td", r.grade || "-", "num"));
            row.appendChild(el("td", r.remark || ""));

            table.appendChild(row);

        });

        card.appendChild(table);

        const summary = el("div", null, "summary");
        summary.appendChild(el("span", "Total marks: " + (s.total_marks === null ? "-" : s.total_marks)));
        summary.appendChild(el("span", "Average: " + (s.average === null ? "-" : s.average)));
        summary.appendChild(el("span", "Position: " + (s.position === null ? "-" : ordinal(s.position) + " of " + report.classSize)));
        const att = s.attendance;
        summary.appendChild(el("span", "Attendance: " + (att && att.total > 0 ? att.present + " / " + att.total + " days" : "-")));
        const att = s.attendance;
        summary.appendChild(el("span", "Attendance: " + (att && att.total > 0 ? att.present + " / " + att.total + " days" : "-")));
        card.appendChild(summary);

        card.appendChild(el("p", "Printed on " + new Date().toLocaleDateString(undefined, { dateStyle: "long" }), "printed"));

        return card;

    }

    function printReport(report) {

        printArea.innerHTML = "";
        printArea.appendChild(buildPrintCard(report));

        window.print();

    }

    window.addEventListener("afterprint", () => {
        printArea.innerHTML = "";
    });

    addPrintStyles();

    //Fees

    function renderFees(fees) {

        const details = el("details", null, "mt-4 py-2 px-3 border rounded-lg");

        const owing = fees.balance > 0;

        details.appendChild(el(
            "summary",
            "Fees and payments · Balance " + money(fees.balance),
            "font-semibold",
            { color: owing ? "#dc2626" : "#166534" }
        ));

        if (fees.charges.length === 0 && fees.payments.length === 0) {
            details.appendChild(el("p", "No fees have been charged yet.", "mt-2 text-zinc-600"));
            return details;
        }

        details.appendChild(el(
            "p",
            "Charged " + money(fees.charged) + ", paid " + money(fees.paid) + ", balance " + money(fees.balance) + ".",
            "mt-2 font-semibold"
        ));

        if (fees.charges.length > 0) {
            details.appendChild(el("p", "Fees charged", "mt-3 font-semibold"));
            details.appendChild(makeTable(
                ["Term", "Amount"],
                fees.charges.map((c) => [c.label, money(c.amount)])
            ));
        }

        if (fees.payments.length > 0) {
            details.appendChild(el("p", "Payments", "mt-3 font-semibold"));
            details.appendChild(makeTable(
                ["Date", "Amount", "Paid by", "Receipt"],
                fees.payments.map((p) => [formatDate(p.date), money(p.amount), p.method, p.receipt || "-"])
            ));
        }

        return details;

    }

    //One card per child

    function renderChild(child) {

        const card = el("section", null, "border border-zinc-200 rounded-xl bg-white p-5 mb-5 shadow-sm", { overflow: "hidden" });

        const topRow = el("div", null, "flex items-center justify-between flex-wrap gap-2 mb-4 pb-3 border-b border-zinc-100");

        const name = el("h2", child.student_name, "text-lg font-bold text-zinc-900");
        wrapLongText(name);
        topRow.appendChild(name);

        topRow.appendChild(el(
            "span",
            child.class_name + (child.section ? " · " + child.section : ""),
            "bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-semibold px-3 py-1 rounded-full"
        ));

        card.appendChild(topRow);

        const results = child.results;

        if (results.status === "published") {

            card.appendChild(renderReport(results.report));

        } else if (results.status === "withheld") {

            const notice = el("p", null, null, {
                border: "1px solid #dc2626",
                background: "#fef2f2",
                color: "#7f1d1d",
                borderRadius: "6px",
                padding: "10px 12px"
            });

            notice.textContent =
                "The school is holding back " + child.student_name + "'s results because school fees are owing. " +
                "Balance owing: " + money(results.balance_owing) + ". " +
                "Please speak to the school office to arrange payment.";

            wrapLongText(notice);
            card.appendChild(notice);

        } else {

            card.appendChild(el("p", "The results for this term have not been published yet.", "text-zinc-600"));

        }

        card.appendChild(renderFees(child.fees));

        return card;

    }

    async function loadChildren() {

        errorText.textContent = "";

        const termId = Number(termSelect.value);

        if (!termId) {
            return;
        }

        const result = await request("/api/parent/children?termId=" + termId);

        if (!result) {
            return;
        }

        if (!result.ok) {
            resultsBox.innerHTML = "";
            errorText.textContent = result.data.message;
            return;
        }

        resultsBox.innerHTML = "";

        if (result.data.children.length === 0) {
            resultsBox.appendChild(el(
                "p", "No students are linked to your account yet. Please contact the school office.", "text-zinc-600"
            ));
            return;
        }

        result.data.children.forEach((child) => {
            resultsBox.appendChild(renderChild(child));
        });

    }

    // Called by script.js when a parent signs in or refreshes the page
    async function loadParentScreen() {

        errorText.textContent = "";

        const result = await request("/api/parent/terms");

        if (!result) {
            return;
        }

        if (!result.ok) {
            errorText.textContent = result.data.message;
            return;
        }

        terms = result.data.terms;

        termSelect.innerHTML = "";

        terms.forEach((t) => {
            const option = document.createElement("option");
            option.value = t.term_id;
            option.textContent = t.academic_year + ", Term " + t.term_number + (t.is_current ? " (current)" : "");
            termSelect.appendChild(option);
        });

        if (terms.length === 0) {
            hintText.textContent = "No term has been set up yet.";
            resultsBox.innerHTML = "";
            return;
        }

        const current = terms.find((t) => t.is_current);

        if (current) {
            termSelect.value = current.term_id;
        }

        hintText.textContent = "Choose a term to see its results. Fees show every term.";

        await loadChildren();

    }

    window.loadParentScreen = loadParentScreen;

    termSelect.addEventListener("change", loadChildren);

})();