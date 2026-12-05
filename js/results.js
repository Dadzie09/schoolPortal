// RESULTS TAB (admin)
(function () {

    const classSelect = document.getElementById("res-class");
    const termSelect = document.getElementById("res-term");
    const statusText = document.getElementById("res-status");
    const completenessBox = document.getElementById("res-completeness");
    const previewBox = document.getElementById("res-preview");
    const publishBtn = document.getElementById("publish-btn");
    const unpublishBtn = document.getElementById("unpublish-btn");
    const printBtn = document.getElementById("print-card-btn");
    const errorText = document.getElementById("res-error");
    const successText = document.getElementById("res-success");
    const printArea = document.getElementById("print-area");

    let data = null;   // the result of the selected class and term

    function authHeaders() {
        return {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + sessionStorage.getItem("token")
        };
    }

    // The colours are set in the HTML. These only change the text.
    function showError(message) {
        successText.textContent = "";
        errorText.textContent = message;
    }

    function showSuccess(message) {
        errorText.textContent = "";
        successText.textContent = message;
    }

    function clearMessages() {
        errorText.textContent = "";
        successText.textContent = "";
    }

    // Sends a request. Returns { ok, data }, or null if the server cannot be reached.
    async function request(path, method, body) {

        try {
            const response = await fetch(API_URL + path, {
                method: method || "GET",
                headers: authHeaders(),
                body: body ? JSON.stringify(body) : undefined
            });

            const json = await response.json();

            return { ok: response.ok, data: json };

        } catch (error) {
            showError("Cannot reach the server. Is it running?");
            return null;
        }

    }

    function ordinal(n) {

        const lastTwo = n % 100;

        if (lastTwo >= 11 && lastTwo <= 13) {
            return n + "th";
        }

        const suffix = { 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th";

        return n + suffix;

    }

    function formatWhen(value) {

        const date = new Date(value);

        if (Number.isNaN(date.getTime())) {
            return "";
        }

        return date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

    }

    function cell(tag, text, style) {

        const element = document.createElement(tag);
        element.textContent = text;

        if (tag === "th") {
            element.className = "text-left px-1 py-[5px] border-b-2 border-b-black font-bold text-zinc-600";
        } else {
            element.className = "px-1 py-[6px] border-b";
        }

        if (style) {
            Object.assign(element.style, style);
        }

        return element;

    }

    function makeTable(headers) {

        const table = document.createElement("table");
        table.className = "w-full border-collapse text-[0.92rem]";

        const head = document.createElement("tr");
        headers.forEach((title) => head.appendChild(cell("th", title)));
        table.appendChild(head);

        return table;

    }

    function scrollBox(table) {

        const box = document.createElement("div");
        box.style.overflowX = "auto";
        box.appendChild(table);

        return box;

    }

    // ---- Drawing the page ----

    function renderCompleteness() {

        completenessBox.innerHTML = "";

        if (data.students.length === 0) {
            const note = document.createElement("p");
            note.className = "text-zinc-600";
            note.textContent = "This class has no active students yet.";
            completenessBox.appendChild(note);
            return;
        }

        if (data.subjects.length === 0) {
            const note = document.createElement("p");
            note.className = "text-zinc-600";
            note.textContent = "This class has no subjects yet. Add them in the Subjects tab.";
            completenessBox.appendChild(note);
            return;
        }

        const table = makeTable(["Subject", "Teacher", "Scores entered"]);

        data.completeness.forEach((c) => {

            const row = document.createElement("tr");
            const done = c.entered === c.total;

            row.appendChild(cell("td", c.subject_name));
            row.appendChild(cell("td", c.teachers.length > 0 ? c.teachers.join(", ") : "No teacher assigned"));
            row.appendChild(cell(
                "td",
                done ? "Complete (" + c.entered + " of " + c.total + ")" : c.entered + " of " + c.total + ", missing " + (c.total - c.entered),
                { color: done ? "#166534" : "#dc2626", fontWeight: "bold" }
            ));

            table.appendChild(row);

        });

        completenessBox.appendChild(scrollBox(table));

    }

    function renderPreview() {

        previewBox.innerHTML = "";

        if (data.students.length === 0 || data.subjects.length === 0) {
            return;
        }

        const headers = ["Position", "Student"]
            .concat(data.subjects.map((s) => s.subject_name))
            .concat(["Total", "Average"]);

        const table = makeTable(headers);

        // Best position first. Students with no scores go last.
        const sorted = data.students.slice().sort((a, b) => {
            if (a.position === null && b.position === null) {
                return a.student_name.localeCompare(b.student_name);
            }
            if (a.position === null) { return 1; }
            if (b.position === null) { return -1; }
            return a.position - b.position;
        });

        sorted.forEach((s) => {

            const row = document.createElement("tr");

            row.appendChild(cell("td", s.position === null ? "-" : ordinal(s.position)));
            row.appendChild(cell("td", s.student_name));

            s.subjects.forEach((r) => {
                row.appendChild(cell(
                    "td",
                    r.total === null ? "-" : r.total + (r.grade ? " (" + r.grade + ")" : "")
                ));
            });

            row.appendChild(cell("td", s.total_marks === null ? "-" : String(s.total_marks)));
            row.appendChild(cell("td", s.average === null ? "-" : String(s.average)));

            table.appendChild(row);

        });

        previewBox.appendChild(scrollBox(table));

    }

    function renderStatus() {

        const parts = [];

        if (data.published) {
            parts.push("Published on " + formatWhen(data.publishedAt) + ". Parents can see these results.");

            if (data.changedSinceLastPublish) {
                parts.push("Scores have changed since then. Click Publish again to update what parents see.");
            }
        } else {
            parts.push("Not published yet. Parents cannot see these results.");
        }

        if (!data.hasGrading) {
            parts.push("Set up grading first, in the Grading tab.");
        }

        statusText.textContent = parts.join(" ");

    }

    function renderButtons() {

        const canPublish = data.students.length > 0 && data.subjects.length > 0 && data.hasGrading;

        publishBtn.classList.toggle("hidden", !canPublish);
        publishBtn.textContent = data.published ? "Publish again (update)" : "Publish results";

        unpublishBtn.classList.toggle("hidden", !data.published);

        printBtn.disabled = data.students.length === 0;
        printBtn.style.opacity = data.students.length === 0 ? "0.5" : "1";

    }

    function clearScreen(message) {

        data = null;

        statusText.textContent = message || "";
        completenessBox.innerHTML = "";
        previewBox.innerHTML = "";

        publishBtn.classList.add("hidden");
        unpublishBtn.classList.add("hidden");

        printBtn.disabled = true;
        printBtn.style.opacity = "0.5";

    }

    // ---- Loading ----

    async function loadResults() {

        clearMessages();

        const classId = Number(classSelect.value);
        const termId = Number(termSelect.value);

        if (!classId || !termId) {
            return;
        }

        const result = await request("/api/results?classId=" + classId + "&termId=" + termId);

        if (!result) {
            return;
        }

        if (!result.ok) {
            clearScreen("");
            showError(result.data.message);
            return;
        }

        data = result.data;

        renderStatus();
        renderCompleteness();
        renderPreview();
        renderButtons();

    }

    async function loadAll() {

        clearMessages();

        const [classesResult, termsResult] = await Promise.all([
            request("/api/classes"),
            request("/api/terms")
        ]);

        if (!classesResult || !termsResult) {
            return;
        }

        if (!classesResult.ok) { showError(classesResult.data.message); return; }
        if (!termsResult.ok) { showError(termsResult.data.message); return; }

        const previousClass = classSelect.value;
        const previousTerm = termSelect.value;

        classSelect.innerHTML = "";

        classesResult.data.classes.forEach((c) => {
            const option = document.createElement("option");
            option.value = c.class_id;
            option.textContent = c.class_name;
            classSelect.appendChild(option);
        });

        termSelect.innerHTML = "";

        termsResult.data.terms.forEach((t) => {
            const option = document.createElement("option");
            option.value = t.term_id;
            option.textContent = t.academic_year + ", Term " + t.term_number + (t.is_current ? " (current)" : "");
            termSelect.appendChild(option);
        });

        if (previousClass && Array.from(classSelect.options).some((o) => o.value === previousClass)) {
            classSelect.value = previousClass;
        }

        if (previousTerm && Array.from(termSelect.options).some((o) => o.value === previousTerm)) {
            termSelect.value = previousTerm;
        } else {
            const current = termsResult.data.terms.find((t) => t.is_current);

            if (current) {
                termSelect.value = current.term_id;
            }
        }

        if (classesResult.data.classes.length === 0) {
            clearScreen("Add your classes first, in the Classes tab.");
            return;
        }

        if (termsResult.data.terms.length === 0) {
            clearScreen("Add a term first, in the Terms tab.");
            return;
        }

        await loadResults();

    }

    // ---- Publish and unpublish ----

    async function publish() {

        if (!data) {
            return;
        }

        clearMessages();

        let force = false;
        const label = data.className + ", " + data.termLabel;

        if (data.complete) {
            if (!confirm("Publish the results for " + label + "? Parents will be able to see them.")) {
                return;
            }
        } else {
            if (!confirm(
                "Some scores are missing (see the list above). Parents will see blanks for those subjects, " +
                "and positions may not be fair.\n\nPublish the results for " + label + " anyway?"
            )) {
                return;
            }

            force = true;
        }

        const wasPublished = data.published;

        publishBtn.disabled = true;

        const result = await request("/api/results/publish", "POST", {
            classId: Number(classSelect.value),
            termId: Number(termSelect.value),
            force: force
        });

        publishBtn.disabled = false;

        if (!result) {
            return;
        }

        if (!result.ok) {
            showError(result.data.message);
            return;
        }

        await loadResults();

        showSuccess(wasPublished ? "Results updated. Parents now see the new scores." : "Results published. Parents can now see them.");

    }

    async function unpublish() {

        if (!data) {
            return;
        }

        clearMessages();

        if (!confirm("Hide these results from parents?")) {
            return;
        }

        unpublishBtn.disabled = true;

        const result = await request("/api/results/unpublish", "POST", {
            classId: Number(classSelect.value),
            termId: Number(termSelect.value)
        });

        unpublishBtn.disabled = false;

        if (!result) {
            return;
        }

        if (!result.ok) {
            showError(result.data.message);
            return;
        }

        await loadResults();

        showSuccess("Results hidden from parents.");

    }

    // ---- Printing report cards ----

    // Only the report cards show when printing. Everything else is hidden.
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
                break-after: page;
                page-break-after: always;
            }
            .report-card:last-child { break-after: auto; page-break-after: auto; }
            .report-card h1 { font-size: 22px; text-align: center; margin: 0; }
            .report-card h2 { font-size: 15px; text-align: center; margin: 4px 0 16px; font-weight: normal; }
            .report-card .who { display: flex; justify-content: space-between; font-size: 14px; margin-bottom: 8px; }
            .report-card table { width: 100%; border-collapse: collapse; margin: 8px 0; font-size: 13px; }
            .report-card th, .report-card td { border: 1px solid #000; padding: 5px 7px; text-align: left; }
            .report-card .num { text-align: center; }
            .report-card .summary { display: flex; justify-content: space-between; font-weight: bold; font-size: 14px; margin-top: 10px; }
            .report-card .signatures { display: flex; justify-content: space-between; margin-top: 48px; font-size: 13px; }
            .report-card .signatures span { border-top: 1px solid #000; padding-top: 4px; min-width: 150px; text-align: center; }
            .report-card .printed { font-size: 11px; margin-top: 16px; color: #444; }
        `;

        document.head.appendChild(style);

    }

    function textElement(tag, text, className) {

        const element = document.createElement(tag);
        element.textContent = text;

        if (className) {
            element.className = className;
        }

        return element;

    }

    function buildReportCard(student) {

        const card = document.createElement("div");
        card.className = "report-card";

        if (data.schoolBadge) {
            const logo = document.createElement("img");
            logo.src = data.schoolBadge;
            logo.alt = data.schoolName + " badge";
            logo.style.display = "block";
            logo.style.width = "56px";
            logo.style.height = "56px";
            logo.style.objectFit = "contain";
            logo.style.margin = "0 auto 6px";
            card.appendChild(logo);
        }

        card.appendChild(textElement("h1", data.schoolName));
        card.appendChild(textElement("h2", "Report card · " + data.termLabel));

        const who = document.createElement("div");
        who.className = "who";
        who.appendChild(textElement("span", "Student: " + student.student_name));
        who.appendChild(textElement("span", "Class: " + data.className + (student.section ? " · " + student.section : "")));
        card.appendChild(who);

        const table = document.createElement("table");

        const head = document.createElement("tr");

        ["Subject", "Class score (" + data.maxClass + ")", "Exam score (" + data.maxExam + ")", "Total (100)", "Grade", "Remark"].forEach((title, index) => {
            head.appendChild(textElement("th", title, index >= 1 && index <= 4 ? "num" : ""));
        });

        table.appendChild(head);

        student.subjects.forEach((r) => {

            const row = document.createElement("tr");

            row.appendChild(textElement("td", r.subject_name));
            row.appendChild(textElement("td", r.class_score === null ? "-" : String(r.class_score), "num"));
            row.appendChild(textElement("td", r.exam_score === null ? "-" : String(r.exam_score), "num"));
            row.appendChild(textElement("td", r.total === null ? "-" : String(r.total), "num"));
            row.appendChild(textElement("td", r.grade || "-", "num"));
            row.appendChild(textElement("td", r.remark || ""));

            table.appendChild(row);

        });

        card.appendChild(table);

        const summary = document.createElement("div");
        summary.className = "summary";
        summary.appendChild(textElement("span", "Total marks: " + (student.total_marks === null ? "-" : student.total_marks)));
        summary.appendChild(textElement("span", "Average: " + (student.average === null ? "-" : student.average)));
        summary.appendChild(textElement(
            "span",
            "Position: " + (student.position === null ? "-" : ordinal(student.position) + " of " + data.classSize)
        ));
        const att = student.attendance;
        summary.appendChild(textElement(
            "span",
            "Attendance: " + (att && att.total > 0 ? att.present + " / " + att.total + " days" : "-")
        ));
        card.appendChild(summary);

        const signatures = document.createElement("div");
        signatures.className = "signatures";
        signatures.appendChild(textElement("span", "Class teacher"));
        signatures.appendChild(textElement("span", "Head teacher"));
        card.appendChild(signatures);

        card.appendChild(textElement("p", "Printed on " + new Date().toLocaleDateString(undefined, { dateStyle: "long" }), "printed"));

        return card;

    }

    function printCards() {

        if (!data || data.students.length === 0) {
            return;
        }

        clearMessages();

        printArea.innerHTML = "";

        data.students.forEach((student) => {
            printArea.appendChild(buildReportCard(student));
        });

        window.print();

    }

    // Clear the cards from the page once printing is finished
    window.addEventListener("afterprint", () => {
        printArea.innerHTML = "";
    });

    addPrintStyles();

    classSelect.addEventListener("change", loadResults);
    termSelect.addEventListener("change", loadResults);
    publishBtn.addEventListener("click", publish);
    unpublishBtn.addEventListener("click", unpublish);
    printBtn.addEventListener("click", printCards);

    // Load everything each time the Results tab is opened
    document.querySelector('[data-tab="results"]').addEventListener("click", loadAll);

})();