// FEES TAB (admin)
(function () {

    const $ = (id) => document.getElementById(id);

    // The rule
    const hideOwing = $("hide-owing");
    const ruleNote = $("rule-note");

    // 1. Fees for a term
    const feeTerm = $("fee-term");
    const feeRowsBox = $("fee-class-rows");
    const saveFeeBtn = $("save-fee-btn");
    const billBtn = $("bill-btn");
    const billNote = $("bill-note");
    const feeError = $("fee-error");
    const feeSuccess = $("fee-success");

    // 2. Payments
    const payClass = $("pay-class");
    const payStudent = $("pay-student");
    const payHint = $("pay-hint");
    const payAmount = $("pay-amount");
    const payDate = $("pay-date");
    const payMethod = $("pay-method");
    const payReceipt = $("pay-receipt");
    const payNote = $("pay-note");
    const recordBtn = $("record-pay-btn");
    const payError = $("pay-error");
    const paySuccess = $("pay-success");

    // 3. Overview
    const ovClass = $("ov-class");
    const ovTerm = $("ov-term");
    const ovOwing = $("ov-owing");
    const ovCsvBtn = $("ov-csv-btn");
    const ovError = $("ov-error");
    const overviewBox = $("fee-overview");

    const inputClass = "w-full border rounded focus:outline focus:outline-2 focus:outline-emerald-800 focus:outline-offset-2 focus:border-emerald-800 p-2";

    let classes = [];
    let terms = [];
    let students = [];       // active students
    let feeRows = [];        // the fee boxes on screen: { classId, input }
    let overview = null;     // the last overview from the server
    let currentBalance = null;

    function authHeaders() {
        return {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + sessionStorage.getItem("token")
        };
    }

    function money(n) {
        return "GH\u20B5 " + Number(n).toLocaleString("en-GH", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });
    }

    // The colours are set in the HTML. These only change the text.
    function say(errorEl, successEl, type, text) {

        errorEl.textContent = type === "error" ? text : "";

        if (successEl) {
            successEl.textContent = type === "success" ? text : "";
        }

    }

    function clearAll() {
        feeError.textContent = "";
        feeSuccess.textContent = "";
        payError.textContent = "";
        paySuccess.textContent = "";
        ovError.textContent = "";
        ruleNote.textContent = "";
    }

    // Sends a request. Returns { ok, data }, or null if the server cannot be reached.
    async function request(path, method, body, errorEl) {

        try {
            const response = await fetch(API_URL + path, {
                method: method || "GET",
                headers: authHeaders(),
                body: body ? JSON.stringify(body) : undefined
            });

            const data = await response.json();

            return { ok: response.ok, data: data };

        } catch (error) {
            errorEl.textContent = "Cannot reach the server. Is it running?";
            return null;
        }

    }

    function termLabel(t) {
        return t.academic_year + ", Term " + t.term_number + (t.is_current ? " (current)" : "");
    }

    // Fills a select and keeps the earlier choice if it still exists
    function fillSelect(select, items, valueOf, labelOf, firstOption) {

        const previous = select.value;

        select.innerHTML = "";

        if (firstOption) {
            const option = document.createElement("option");
            option.value = firstOption.value;
            option.textContent = firstOption.label;
            select.appendChild(option);
        }

        items.forEach((item) => {
            const option = document.createElement("option");
            option.value = valueOf(item);
            option.textContent = labelOf(item);
            select.appendChild(option);
        });

        if (previous && Array.from(select.options).some((o) => o.value === previous)) {
            select.value = previous;
        }

    }

    function makeButton(text, onClick) {

        const button = document.createElement("button");
        button.type = "button";
        button.textContent = text;
        button.className = "border rounded py-1 px-3 hover:bg-zinc-200 bg-white font-bold text-emerald-800";
        button.addEventListener("click", onClick);

        return button;

    }

    // ---------- THE RULE ----------

    async function saveRule() {

        ruleNote.style.color = "";
        ruleNote.textContent = "";

        const wanted = hideOwing.checked;

        const result = await request("/api/fees/settings", "PUT", { hideResultsWhenOwing: wanted }, ruleNote);

        if (!result || !result.ok) {
            hideOwing.checked = !wanted;
            ruleNote.style.color = "#dc2626";

            if (result) {
                ruleNote.textContent = result.data.message;
            }

            return;
        }

        ruleNote.textContent = wanted
            ? "Saved. Results are hidden from parents while fees are owing."
            : "Saved. Results are no longer hidden because of fees.";

        await loadOverview();

    }

    // ---------- 1. FEES FOR A TERM ----------

    function renderFeeRows(list) {

        feeRowsBox.innerHTML = "";
        feeRows = [];

        list.forEach((c) => {

            const label = document.createElement("label");
            label.className = "text-lg font-medium";
            label.textContent = c.class_name + " (GH\u20B5)";

            const input = document.createElement("input");
            input.type = "number";
            input.min = 0;
            input.step = "0.01";
            input.inputMode = "decimal";
            input.placeholder = "No fee set";
            input.className = inputClass;
            input.value = c.fee_amount === null ? "" : c.fee_amount;
            label.htmlFor = "";

            feeRowsBox.appendChild(label);
            feeRowsBox.appendChild(input);

            feeRows.push({ classId: c.class_id, input: input });

        });

    }

    async function loadFees() {

        const termId = Number(feeTerm.value);

        if (!termId) {
            return;
        }

        const result = await request("/api/fees?termId=" + termId, "GET", null, feeError);

        if (!result) {
            return;
        }

        if (!result.ok) {
            say(feeError, feeSuccess, "error", result.data.message);
            return;
        }

        renderFeeRows(result.data.classes);

        const waiting = result.data.toCharge;
        const done = result.data.alreadyCharged;

        if (waiting === 0 && done === 0) {
            billNote.textContent = "Set the fees above and save them. Then charge the students.";
        } else {
            billNote.textContent =
                waiting + (waiting === 1 ? " student is" : " students are") + " waiting to be charged. " +
                done + " already charged (they keep their original amount, even if you change a fee).";
        }

        billBtn.disabled = waiting === 0;
        billBtn.style.opacity = waiting === 0 ? "0.5" : "1";
        billBtn.style.cursor = waiting === 0 ? "not-allowed" : "pointer";

    }

    async function saveFees() {

        say(feeError, feeSuccess, "error", "");

        const fees = [];

        for (const row of feeRows) {

            const text = row.input.value.trim();

            if (text === "") {
                fees.push({ classId: row.classId, amount: null });
                continue;
            }

            const amount = Number(text);

            if (!Number.isFinite(amount) || amount < 0 || Number(amount.toFixed(2)) !== amount) {
                say(feeError, feeSuccess, "error", "Fees must be numbers of 0 or more, with at most 2 decimals.");
                return;
            }

            fees.push({ classId: row.classId, amount: amount });

        }

        if (fees.length === 0) {
            say(feeError, feeSuccess, "error", "Add your classes first, in the Classes tab.");
            return;
        }

        saveFeeBtn.disabled = true;

        const result = await request("/api/fees", "PUT", { termId: Number(feeTerm.value), fees: fees }, feeError);

        saveFeeBtn.disabled = false;

        if (!result) {
            return;
        }

        if (!result.ok) {
            say(feeError, feeSuccess, "error", result.data.message);
            return;
        }

        await loadFees();

        say(feeError, feeSuccess, "success", "Fees saved.");

    }

    async function chargeStudents() {

        say(feeError, feeSuccess, "error", "");

        const term = terms.find((t) => String(t.term_id) === feeTerm.value);

        if (!term) {
            return;
        }

        if (!confirm(
            "Charge the waiting students their fees for " + term.academic_year + ", Term " + term.term_number +
            "? Students who were already charged are not changed."
        )) {
            return;
        }

        billBtn.disabled = true;

        const result = await request("/api/fees/charge", "POST", { termId: Number(feeTerm.value) }, feeError);

        if (!result) {
            billBtn.disabled = false;
            return;
        }

        if (!result.ok) {
            say(feeError, feeSuccess, "error", result.data.message);
            await loadFees();
            return;
        }

        const n = result.data.charged;

        await Promise.all([loadFees(), loadOverview(), updateHint()]);

        say(
            feeError, feeSuccess, "success",
            n === 0 ? "Nobody new to charge." : "Charged " + n + (n === 1 ? " student." : " students.")
        );

    }

    // ---------- 2. PAYMENTS ----------

    const paySearch = $("pay-search");
    const paySearchResults = $("pay-search-results");
    const payStudentCard = $("pay-student-card");
    const ovSearch = $("ov-search");

    function selectStudentForPayment(student) {
        if (!student) return;
        payClass.value = String(student.class_id);
        fillPayStudents();
        payStudent.value = String(student.student_id);
        if (paySearchResults) {
            paySearchResults.classList.add("hidden");
        }
        if (paySearch) {
            paySearch.value = "";
        }
        updateHint();
    }

    function renderPaySearchResults() {
        if (!paySearch || !paySearchResults) return;
        const q = paySearch.value.trim().toLowerCase();

        if (!q) {
            paySearchResults.innerHTML = "";
            paySearchResults.classList.add("hidden");
            return;
        }

        const matches = students.filter((s) => {
            return (
                s.student_name.toLowerCase().includes(q) ||
                (s.class_name && s.class_name.toLowerCase().includes(q)) ||
                (s.section && s.section.toLowerCase().includes(q)) ||
                (s.parent_name && s.parent_name.toLowerCase().includes(q)) ||
                (s.parent_phone && s.parent_phone.includes(q))
            );
        }).slice(0, 15);

        paySearchResults.innerHTML = "";

        if (matches.length === 0) {
            const li = document.createElement("li");
            li.className = "p-3 text-sm text-zinc-500";
            li.textContent = "No matching student found.";
            paySearchResults.appendChild(li);
            paySearchResults.classList.remove("hidden");
            return;
        }

        matches.forEach((s) => {
            const li = document.createElement("li");
            li.className = "p-2.5 hover:bg-emerald-50 cursor-pointer flex items-center justify-between gap-2 flex-wrap";

            const left = document.createElement("div");
            const nameSpan = document.createElement("span");
            nameSpan.className = "font-semibold text-zinc-900";
            nameSpan.textContent = s.student_name;

            const classBadge = document.createElement("span");
            classBadge.className = "ml-2 text-xs font-semibold bg-zinc-100 text-zinc-700 px-2 py-0.5 rounded";
            classBadge.textContent = s.class_name + (s.section ? " · " + s.section : "");

            left.appendChild(nameSpan);
            left.appendChild(classBadge);

            const right = document.createElement("span");
            right.className = "text-xs text-zinc-500";
            right.textContent = "Parent: " + s.parent_name + " (" + s.parent_phone + ")";

            li.appendChild(left);
            li.appendChild(right);

            li.addEventListener("click", () => selectStudentForPayment(s));
            paySearchResults.appendChild(li);
        });

        paySearchResults.classList.remove("hidden");
    }

    if (paySearch) {
        paySearch.addEventListener("input", renderPaySearchResults);
        document.addEventListener("click", (e) => {
            if (paySearchResults && !paySearch.contains(e.target) && !paySearchResults.contains(e.target)) {
                paySearchResults.classList.add("hidden");
            }
        });
    }

    function fillPayStudents() {

        const classId = Number(payClass.value);

        const list = students.filter((s) => s.class_id === classId);

        payStudent.innerHTML = "";

        if (list.length === 0) {
            const option = document.createElement("option");
            option.value = "";
            option.textContent = "No active students in this class";
            payStudent.appendChild(option);
            return;
        }

        list.forEach((s) => {
            const option = document.createElement("option");
            option.value = s.student_id;
            option.textContent = s.student_name + (s.section ? " (" + s.section + ")" : "");
            payStudent.appendChild(option);
        });

    }

    async function updateHint() {

        currentBalance = null;

        const studentId = Number(payStudent.value);

        if (!studentId) {
            payHint.textContent = "";
            if (payStudentCard) payStudentCard.innerHTML = "";
            return;
        }

        const studentInfo = students.find((s) => s.student_id === studentId);

        const result = await request("/api/fees/balance?studentId=" + studentId, "GET", null, payError);

        if (!result || !result.ok) {
            payHint.textContent = "";
            if (payStudentCard) payStudentCard.innerHTML = "";
            return;
        }

        currentBalance = result.data.balance;

        if (payStudentCard && studentInfo) {
            payStudentCard.innerHTML = "";

            const card = document.createElement("div");
            card.className = "border border-zinc-200 rounded-xl bg-white p-4 shadow-sm";

            const top = document.createElement("div");
            top.className = "flex items-center justify-between flex-wrap gap-2 pb-3 border-b border-zinc-100";

            const who = document.createElement("div");
            const nameEl = document.createElement("p");
            nameEl.className = "font-bold text-lg text-zinc-900";
            nameEl.textContent = studentInfo.student_name;

            const subEl = document.createElement("p");
            subEl.className = "text-sm text-zinc-600";
            subEl.textContent =
                studentInfo.class_name +
                (studentInfo.section ? " · Section: " + studentInfo.section : "") +
                " · Parent: " + studentInfo.parent_name + " (" + studentInfo.parent_phone + ")";

            who.appendChild(nameEl);
            who.appendChild(subEl);
            top.appendChild(who);

            if (result.data.balance > 0) {
                const fillBtn = makeButton("Fill full balance (" + money(result.data.balance) + ")", () => {
                    payAmount.value = result.data.balance.toFixed(2);
                    payAmount.focus();
                });
                top.appendChild(fillBtn);
            }

            card.appendChild(top);

            const stats = document.createElement("div");
            stats.className = "grid grid-cols-3 gap-3 mt-3 max-[600px]:grid-cols-1";

            [
                { label: "Total charged", val: money(result.data.charged), color: "text-zinc-900" },
                { label: "Total paid", val: money(result.data.paid), color: "text-emerald-800" },
                {
                    label: "Balance owing",
                    val: money(result.data.balance),
                    color: result.data.balance > 0 ? "text-red-600" : "text-emerald-800"
                }
            ].forEach((st) => {
                const box = document.createElement("div");
                box.className = "bg-zinc-50 border border-zinc-200 rounded-lg px-3 py-2";
                const lbl = document.createElement("p");
                lbl.className = "text-xs text-zinc-500 font-medium";
                lbl.textContent = st.label;
                const val = document.createElement("p");
                val.className = "text-base font-bold " + st.color;
                val.textContent = st.val;
                box.appendChild(lbl);
                box.appendChild(val);
                stats.appendChild(box);
            });

            card.appendChild(stats);

            const stuPayments = result.data.payments || [];
            if (stuPayments.length > 0) {
                const details = document.createElement("details");
                details.className = "mt-3 pt-2 border-t border-zinc-100 text-sm";
                const summary = document.createElement("summary");
                summary.className = "font-semibold text-emerald-800 cursor-pointer";
                summary.textContent =
                    "Previous payments for " + studentInfo.student_name + " (" + stuPayments.length + ")";
                details.appendChild(summary);

                const list = document.createElement("ul");
                list.className = "list-none p-0 mt-2 space-y-1 text-zinc-700";
                stuPayments.forEach((p) => {
                    const li = document.createElement("li");
                    li.className = "flex items-center justify-between flex-wrap gap-2 py-1.5 border-b border-zinc-100 last:border-b-0";
                    const leftSpan = document.createElement("span");
                    leftSpan.textContent =
                        p.date + " · " + p.term_label + " · " + (p.method.replace("_", " ")) +
                        (p.receipt ? " (Receipt: " + p.receipt + ")" : "");
                    const rightGroup = document.createElement("span");
                    rightGroup.className = "flex items-center gap-2";
                    const amountSpan = document.createElement("span");
                    amountSpan.className = "font-bold text-emerald-800";
                    amountSpan.textContent = money(p.amount);

                    const voidBtn = document.createElement("button");
                    voidBtn.type = "button";
                    voidBtn.textContent = "Void";
                    voidBtn.className = "border border-red-200 rounded-lg py-0.5 px-2 bg-white hover:bg-red-50 text-red-700 text-xs font-semibold transition-colors";
                    voidBtn.addEventListener("click", async () => {
                        if (!confirm("Void this payment of " + money(p.amount) + " on " + p.date + "? The student's balance will be updated.")) {
                            return;
                        }
                        say(payError, paySuccess, "error", "");
                        voidBtn.disabled = true;
                        const delRes = await request("/api/fees/payments/" + p.payment_id, "DELETE", null, payError);
                        voidBtn.disabled = false;
                        if (!delRes || !delRes.ok) {
                            if (delRes) say(payError, paySuccess, "error", delRes.data.message);
                            return;
                        }
                        await Promise.all([loadOverview(), updateHint()]);
                        say(payError, paySuccess, "success", "Payment voided. New balance: " + money(delRes.data.balance) + ".");
                    });

                    rightGroup.appendChild(amountSpan);
                    rightGroup.appendChild(voidBtn);
                    li.appendChild(leftSpan);
                    li.appendChild(rightGroup);
                    list.appendChild(li);
                });
                details.appendChild(list);
                card.appendChild(details);
            }

            payStudentCard.appendChild(card);
        }

    }

    async function recordPayment() {

        say(payError, paySuccess, "error", "");

        const studentId = Number(payStudent.value);
        const amountText = payAmount.value.trim();
        const amount = Number(amountText);

        if (!studentId) {
            say(payError, paySuccess, "error", "Choose a student.");
            return;
        }

        if (amountText === "" || !Number.isFinite(amount) || amount <= 0 || Number(amount.toFixed(2)) !== amount) {
            say(payError, paySuccess, "error", "Enter an amount above 0, with at most 2 decimals.");
            return;
        }

        if (!payDate.value) {
            say(payError, paySuccess, "error", "Choose the payment date.");
            return;
        }

        if (currentBalance !== null && amount > currentBalance) {
            const question = currentBalance > 0
                ? "This is more than the balance of " + money(currentBalance) + ". Record it anyway?"
                : "This student owes nothing right now. Record the payment anyway (it will count as an advance)?";

            if (!confirm(question)) {
                return;
            }
        }

        recordBtn.disabled = true;

        const result = await request("/api/fees/payments", "POST", {
            studentId: studentId,
            amount: amount,
            date: payDate.value,
            method: payMethod.value,
            receipt: payReceipt.value.trim(),
            note: payNote.value.trim()
        }, payError);

        recordBtn.disabled = false;

        if (!result) {
            return;
        }

        if (!result.ok) {
            say(payError, paySuccess, "error", result.data.message);
            return;
        }

        payAmount.value = "";
        payReceipt.value = "";
        payNote.value = "";

        await Promise.all([loadOverview(), updateHint()]);

        say(
            payError, paySuccess, "success",
            "Payment of " + money(amount) + " recorded. New balance: " + money(result.data.balance) + "."
        );

    }

    // ---------- 3. OVERVIEW ----------

    function currentOrSelectedTermId() {
        const current = terms.find((t) => t.is_current);
        return current ? current.term_id : Number(feeTerm.value);
    }

    function shownStudents() {

        if (!overview) {
            return [];
        }

        return ovOwing.checked
            ? overview.students.filter((s) => s.balance > 0)
            : overview.students;

    }

    function statusText(status) {

        if (status === "withheld") { return "WITHHELD"; }
        if (status === "allowed") { return "Allowed by school"; }

        return "Visible";

    }

    function cell(tag, text, style) {

        const element = document.createElement(tag);
        element.textContent = text;

        element.className = tag === "th"
            ? "text-left px-1 py-[5px] border-b-2 border-b-black font-bold text-zinc-600"
            : "px-1 py-[6px] border-b";

        if (style) {
            Object.assign(element.style, style);
        }

        return element;

    }

    function renderOverview() {

        overviewBox.innerHTML = "";

        if (!overview) {
            return;
        }

        const list = shownStudents();

        if (list.length === 0) {
            const note = document.createElement("p");
            note.className = "text-zinc-600";
            note.textContent = ovOwing.checked ? "Nobody owes any fees here." : "No active students to show.";
            overviewBox.appendChild(note);
            return;
        }

        const table = document.createElement("table");
        table.className = "w-full border-collapse text-[0.92rem]";

        const head = document.createElement("tr");
        ["Student", "Class", "Charged", "Paid", "Balance", "Results", ""].forEach((title) => {
            head.appendChild(cell("th", title));
        });
        table.appendChild(head);

        let totalCharged = 0;
        let totalPaid = 0;

        list.forEach((s) => {

            totalCharged += Math.round(s.charged * 100);
            totalPaid += Math.round(s.paid * 100);

            const row = document.createElement("tr");

            row.appendChild(cell("td", s.student_name));
            row.appendChild(cell("td", s.class_name));
            row.appendChild(cell("td", money(s.charged)));
            row.appendChild(cell("td", money(s.paid)));
            row.appendChild(cell("td", money(s.balance), {
                fontWeight: "bold",
                color: s.balance > 0 ? "#dc2626" : "#166534"
            }));
            row.appendChild(cell("td", statusText(s.status), s.status === "withheld" ? { fontWeight: "bold", color: "#dc2626" } : null));

            const action = document.createElement("td");
            action.className = "px-1 py-[6px] border-b";

            if (s.status === "withheld") {
                action.appendChild(makeButton("Allow results", () => setRelease(s, true)));
            } else if (s.status === "allowed") {
                action.appendChild(makeButton("Withhold again", () => setRelease(s, false)));
            }

            row.appendChild(action);
            table.appendChild(row);

        });

        const totalRow = document.createElement("tr");
        const bold = { fontWeight: "bold" };

        totalRow.appendChild(cell("td", "Total", bold));
        totalRow.appendChild(cell("td", ""));
        totalRow.appendChild(cell("td", money(totalCharged / 100), bold));
        totalRow.appendChild(cell("td", money(totalPaid / 100), bold));
        totalRow.appendChild(cell("td", money((totalCharged - totalPaid) / 100), bold));
        totalRow.appendChild(cell("td", ""));
        totalRow.appendChild(cell("td", ""));
        table.appendChild(totalRow);

        const scroll = document.createElement("div");
        scroll.style.overflowX = "auto";
        scroll.appendChild(table);

        overviewBox.appendChild(scroll);

    }

    async function loadOverview() {

        ovError.textContent = "";

        const termId = currentOrSelectedTermId();

        if (!termId || !ovClass.value) {
            return;
        }

        const result = await request(
            "/api/fees/overview?classId=" + encodeURIComponent(ovClass.value) + "&termId=" + termId,
            "GET", null, ovError
        );

        if (!result) {
            return;
        }

        if (!result.ok) {
            ovError.textContent = result.data.message;
            return;
        }

        overview = result.data;

        renderOverview();

    }

    async function setRelease(student, allowed) {

        ovError.textContent = "";

        const result = await request("/api/fees/releases", "PUT", {
            studentId: student.student_id,
            termId: currentOrSelectedTermId(),
            allowed: allowed
        }, ovError);

        if (!result) {
            return;
        }

        if (!result.ok) {
            ovError.textContent = result.data.message;
            return;
        }

        await loadOverview();

    }

    // ---------- CSV ----------

    function csvText(value) {

        let text = String(value);

        // A leading = + - @ could run as a formula in Excel, so it is made harmless
        if (/^[=+\-@\t\r]/.test(text)) {
            text = "'" + text;
        }

        return '"' + text.replace(/"/g, '""') + '"';

    }

    function downloadCsv() {

        const list = shownStudents();

        if (list.length === 0) {
            return;
        }

        const lines = ["Student,Class,Charged,Paid,Balance,Results"];

        list.forEach((s) => {
            lines.push([
                csvText(s.student_name),
                csvText(s.class_name),
                s.charged.toFixed(2),
                s.paid.toFixed(2),
                s.balance.toFixed(2),
                csvText(statusText(s.status))
            ].join(","));
        });

        const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });

        const url = URL.createObjectURL(blob);

        const link = document.createElement("a");
        link.href = url;
        link.download = "fee-overview.csv";
        document.body.appendChild(link);
        link.click();
        link.remove();

        URL.revokeObjectURL(url);

    }

    // ---------- LOADING ----------

    async function loadAll() {

        clearAll();

        const [classesResult, termsResult, studentsResult, settingsResult] = await Promise.all([
            request("/api/classes", "GET", null, feeError),
            request("/api/terms", "GET", null, feeError),
            request("/api/students", "GET", null, feeError),
            request("/api/fees/settings", "GET", null, feeError)
        ]);

        if (!classesResult || !termsResult || !studentsResult || !settingsResult) {
            return;
        }

        for (const r of [classesResult, termsResult, studentsResult, settingsResult]) {
            if (!r.ok) {
                say(feeError, feeSuccess, "error", r.data.message);
                return;
            }
        }

        classes = classesResult.data.classes;
        terms = termsResult.data.terms;
        students = studentsResult.data.students.filter((s) => s.status === "active");

        hideOwing.checked = settingsResult.data.hideResultsWhenOwing;

        fillSelect(feeTerm, terms, (t) => t.term_id, termLabel);
        fillSelect(payClass, classes, (c) => c.class_id, (c) => c.class_name);
        fillSelect(ovClass, classes, (c) => c.class_id, (c) => c.class_name, { value: "all", label: "All classes" });

        // Start on the current term, and re-sync if the current term changed in the Terms tab
        const current = terms.find((t) => t.is_current);
        const currentId = current ? String(current.term_id) : "";
        const previousCurrentId = feeTerm.dataset.currentTermId || "";

        if (current && (!feeTerm.dataset.touched || previousCurrentId !== currentId)) {
            feeTerm.value = current.term_id;
        }
        feeTerm.dataset.currentTermId = currentId;

        if (!payDate.value) {
            payDate.value = new Date().toLocaleDateString("en-CA");
        }

        if (terms.length === 0) {
            say(feeError, feeSuccess, "error", "Add a term first, in the Terms tab.");
            feeRowsBox.innerHTML = "";
            return;
        }

        if (classes.length === 0) {
            say(feeError, feeSuccess, "error", "Add your classes first, in the Classes tab.");
            return;
        }

        fillPayStudents();

        await Promise.all([loadFees(), loadOverview(), updateHint()]);

    }

    hideOwing.addEventListener("change", saveRule);

    feeTerm.addEventListener("change", () => {
        feeTerm.dataset.touched = "yes";
        say(feeError, feeSuccess, "error", "");
        loadFees();
    });

    saveFeeBtn.addEventListener("click", saveFees);
    billBtn.addEventListener("click", chargeStudents);

    payClass.addEventListener("change", async () => {
        fillPayStudents();
        await updateHint();
    });

    payStudent.addEventListener("change", updateHint);
    recordBtn.addEventListener("click", recordPayment);

    ovClass.addEventListener("change", loadOverview);
    ovOwing.addEventListener("change", renderOverview);
    ovCsvBtn.addEventListener("click", downloadCsv);

    // Load everything each time the Fees tab is opened
    document.querySelector('[data-tab="fees"]').addEventListener("click", loadAll);

})();