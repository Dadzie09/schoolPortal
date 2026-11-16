// TEACHER SCORE ENTRY
// Uses API_URL from script.js (loaded first).
// script.js calls loadTeacherScreen() when a teacher signs in or refreshes the page.

(function () {

    const emptyText = document.getElementById("teacher-empty");
    const section = document.getElementById("score-section");
    const assignmentSelect = document.getElementById("score-assignment");
    const termSelect = document.getElementById("score-term");
    const hintText = document.getElementById("score-hint");
    const tableWrap = document.getElementById("score-table-wrap");
    const saveBtn = document.getElementById("save-scores-btn");
    const errorText = document.getElementById("score-error");
    const successText = document.getElementById("score-success");

    const inputClass = "border border-zinc-300 rounded-lg px-2.5 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-800 focus:border-emerald-800";

    let assignments = [];
    let terms = [];
    let bands = [];          // grade bands, highest first
    let maxClass = 30;
    let maxExam = 70;
    let published = false;
    let rows = [];           // one entry per student on screen
    let dirty = false;       // true when there are unsaved changes
    let lastAssignment = "";
    let lastTerm = "";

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

            const data = await response.json();

            return { ok: response.ok, data: data };

        } catch (error) {
            showError("Cannot reach the server. Is it running?");
            return null;
        }

    }

    function round2(n) {
        return Math.round(n * 100) / 100;
    }

    function gradeFor(total) {
        const match = bands.find((b) => total >= b.from);
        return match ? match.grade : "";
    }

    function currentIds() {

        const parts = assignmentSelect.value.split("-").map(Number);

        return { classId: parts[0], subjectId: parts[1], termId: Number(termSelect.value) };

    }

    function selectedLabel() {

        const assignment = assignments.find(
            (a) => a.class_id + "-" + a.subject_id === assignmentSelect.value
        );

        const term = terms.find((t) => String(t.term_id) === termSelect.value);

        if (!assignment || !term) {
            return "";
        }

        return assignment.class_name + " · " + assignment.subject_name + " · " +
            term.academic_year + ", Term " + term.term_number;

    }

    // ---- The score table ----

    // Reads one box. Returns null (empty), a number, or NaN (not a valid number).
    function readBox(input) {

        const text = input.value.trim();

        if (text === "") {
            return null;
        }

        const number = Number(text);

        return Number.isFinite(number) ? number : NaN;

    }

    function isValid(value, max) {
        return value !== null && !Number.isNaN(value) && value >= 0 && value <= max &&
            Number(value.toFixed(2)) === value;
    }

    function updateProgress() {

        const done = rows.filter((r) => {
            const c = readBox(r.classInput);
            const e = readBox(r.examInput);
            return isValid(c, maxClass) && isValid(e, maxExam);
        }).length;

        hintText.textContent =
            selectedLabel() + ". Class score out of " + maxClass + ", exam score out of " + maxExam + ". " +
            done + " of " + rows.length + (rows.length === 1 ? " student has" : " students have") + " scores." +
            (published ? " Results for this class are already published. After you save a change, ask the admin to publish again." : "");

    }

    // Works out the total and grade for one row, and marks bad numbers
    function updateRow(row) {

        const c = readBox(row.classInput);
        const e = readBox(row.examInput);

        const classBad = c !== null && !isValid(c, maxClass);
        const examBad = e !== null && !isValid(e, maxExam);

        row.classInput.style.borderColor = classBad ? "#dc2626" : "";
        row.examInput.style.borderColor = examBad ? "#dc2626" : "";

        if (isValid(c, maxClass) && isValid(e, maxExam)) {
            const total = round2(c + e);
            row.totalCell.textContent = total;
            row.gradeCell.textContent = gradeFor(total);
        } else {
            row.totalCell.textContent = "";
            row.gradeCell.textContent = "";
        }

    }

    function makeScoreInput(value, max) {

        const input = document.createElement("input");
        input.type = "number";
        input.min = 0;
        input.max = max;
        input.step = "0.01";
        input.inputMode = "decimal";
        input.className = inputClass;
        input.style.width = "100px";
        input.value = value === null ? "" : value;

        return input;

    }

    function renderTable(students) {

        tableWrap.innerHTML = "";
        rows = [];

        if (students.length === 0) {
            const note = document.createElement("p");
            note.className = "text-zinc-600";
            note.textContent = "There are no active students in this class yet.";
            tableWrap.appendChild(note);
            saveBtn.classList.add("hidden");
            return;
        }

        saveBtn.classList.remove("hidden");

        const wrap = document.createElement("div");
        wrap.className = "border border-zinc-200 rounded-xl overflow-hidden";
        wrap.style.overflowX = "auto";

        const table = document.createElement("table");
        table.className = "w-full border-collapse text-sm";

        const head = document.createElement("tr");
        head.className = "bg-zinc-50 border-b border-zinc-200";

        ["Student", "Class score (" + maxClass + ")", "Exam score (" + maxExam + ")", "Total (100)", "Grade"].forEach((title) => {
            const th = document.createElement("th");
            th.className = "text-left px-3 py-2.5 font-semibold text-zinc-700";
            th.textContent = title;
            head.appendChild(th);
        });

        table.appendChild(head);

        students.forEach((s) => {

            const tr = document.createElement("tr");
            tr.className = "border-b border-zinc-100 last:border-b-0 hover:bg-zinc-50/70";

            const nameCell = document.createElement("td");
            nameCell.className = "px-3 py-2.5 font-medium text-zinc-900";
            nameCell.textContent = s.student_name;

            const classCell = document.createElement("td");
            classCell.className = "px-3 py-2";
            const classInput = makeScoreInput(s.class_score, maxClass);
            classInput.setAttribute("aria-label", "Class score for " + s.student_name);
            classCell.appendChild(classInput);

            const examCell = document.createElement("td");
            examCell.className = "px-3 py-2";
            const examInput = makeScoreInput(s.exam_score, maxExam);
            examInput.setAttribute("aria-label", "Exam score for " + s.student_name);
            examCell.appendChild(examInput);

            const totalCell = document.createElement("td");
            totalCell.className = "px-3 py-2.5 font-medium text-zinc-800";

            const gradeCell = document.createElement("td");
            gradeCell.className = "px-3 py-2.5 font-bold text-emerald-900";

            tr.appendChild(nameCell);
            tr.appendChild(classCell);
            tr.appendChild(examCell);
            tr.appendChild(totalCell);
            tr.appendChild(gradeCell);
            table.appendChild(tr);

            const row = {
                studentId: s.student_id,
                name: s.student_name,
                classInput: classInput,
                examInput: examInput,
                totalCell: totalCell,
                gradeCell: gradeCell
            };

            rows.push(row);

            [classInput, examInput].forEach((input) => {
                input.addEventListener("input", () => {
                    dirty = true;
                    updateRow(row);
                    updateProgress();
                });
            });

            updateRow(row);

        });

        // Enter moves to the next box: class score, exam score, then the next student
        const boxes = rows.flatMap((r) => [r.classInput, r.examInput]);

        boxes.forEach((box, index) => {
            box.addEventListener("keydown", (event) => {
                if (event.key === "Enter") {
                    event.preventDefault();

                    if (boxes[index + 1]) {
                        boxes[index + 1].focus();
                        boxes[index + 1].select();
                    }
                }
            });
        });

        wrap.appendChild(table);
        tableWrap.appendChild(wrap);

    }

    // ---- Loading ----

    async function loadStudents() {

        clearMessages();

        const ids = currentIds();

        if (!ids.classId || !ids.subjectId || !ids.termId) {
            return;
        }

        const query = "?classId=" + ids.classId + "&subjectId=" + ids.subjectId + "&termId=" + ids.termId;

        const result = await request("/api/scores" + query);

        if (!result) {
            return;
        }

        if (!result.ok) {
            showError(result.data.message);
            tableWrap.innerHTML = "";
            saveBtn.classList.add("hidden");
            return;
        }

        maxClass = result.data.maxClass;
        maxExam = result.data.maxExam;
        published = result.data.published;

        dirty = false;

        renderTable(result.data.students);
        updateProgress();

    }

    function fillSelects() {

        assignmentSelect.innerHTML = "";

        assignments.forEach((a) => {
            const option = document.createElement("option");
            option.value = a.class_id + "-" + a.subject_id;
            option.textContent = a.class_name + " · " + a.subject_name;
            assignmentSelect.appendChild(option);
        });

        termSelect.innerHTML = "";

        terms.forEach((t) => {
            const option = document.createElement("option");
            option.value = t.term_id;
            option.textContent = t.academic_year + ", Term " + t.term_number + (t.is_current ? " (current)" : "");
            termSelect.appendChild(option);
        });

        // Start on the current term
        const current = terms.find((t) => t.is_current) || terms[0];

        if (current) {
            termSelect.value = current.term_id;
        }

        lastAssignment = assignmentSelect.value;
        lastTerm = termSelect.value;

    }

    // Called by script.js when a teacher signs in or refreshes the page
    async function loadTeacherScreen() {

        clearMessages();

        const [assignmentsResult, termsResult, gradingResult] = await Promise.all([
            request("/api/scores/assignments"),
            request("/api/terms"),
            request("/api/grading")
        ]);

        if (!assignmentsResult || !termsResult || !gradingResult) {
            return;
        }

        if (!assignmentsResult.ok) { showError(assignmentsResult.data.message); return; }
        if (!termsResult.ok) { showError(termsResult.data.message); return; }
        if (!gradingResult.ok) { showError(gradingResult.data.message); return; }

        assignments = assignmentsResult.data.assignments;
        terms = termsResult.data.terms;

        bands = gradingResult.data.bands.slice().sort((a, b) => b.from - a.from);

        // No classes yet
        emptyText.classList.toggle("hidden", assignments.length > 0);
        section.classList.toggle("hidden", assignments.length === 0);

        if (assignments.length === 0) {
            return;
        }

        if (terms.length === 0) {
            section.classList.add("hidden");
            emptyText.textContent = "No term has been set up yet. Ask the school admin.";
            emptyText.classList.remove("hidden");
            return;
        }

        fillSelects();

        await loadStudents();

    }

    window.loadTeacherScreen = loadTeacherScreen;

    // ---- Saving ----

    async function saveScores() {

        clearMessages();

        const scores = [];

        for (const row of rows) {

            const c = readBox(row.classInput);
            const e = readBox(row.examInput);

            if (Number.isNaN(c) || Number.isNaN(e)) {
                showError(row.name + ": enter numbers only.");
                return;
            }

            if (c === null && e === null) {
                scores.push({ studentId: row.studentId, classScore: null, examScore: null });
                continue;
            }

            if (c === null || e === null) {
                showError("Enter both the class score and the exam score for " + row.name + ", or leave both empty.");
                return;
            }

            if (!isValid(c, maxClass)) {
                showError(row.name + ": the class score must be from 0 to " + maxClass + ", with at most 2 decimals.");
                return;
            }

            if (!isValid(e, maxExam)) {
                showError(row.name + ": the exam score must be from 0 to " + maxExam + ", with at most 2 decimals.");
                return;
            }

            scores.push({ studentId: row.studentId, classScore: c, examScore: e });

        }

        const ids = currentIds();

        saveBtn.disabled = true;

        const result = await request("/api/scores/save", "POST", {
            classId: ids.classId,
            subjectId: ids.subjectId,
            termId: ids.termId,
            scores: scores
        });

        saveBtn.disabled = false;

        if (!result) {
            return;
        }

        if (!result.ok) {
            showError(result.data.message);
            return;
        }

        await loadStudents();

        showSuccess("Scores saved.");

    }

    saveBtn.addEventListener("click", saveScores);

    // Warn before leaving unsaved scores when changing class, subject or term
    assignmentSelect.addEventListener("change", async () => {

        if (dirty && !confirm("You have unsaved scores. Leave without saving?")) {
            assignmentSelect.value = lastAssignment;
            return;
        }

        lastAssignment = assignmentSelect.value;

        await loadStudents();

    });

    termSelect.addEventListener("change", async () => {

        if (dirty && !confirm("You have unsaved scores. Leave without saving?")) {
            termSelect.value = lastTerm;
            return;
        }

        lastTerm = termSelect.value;

        await loadStudents();

    });

    window.addEventListener("beforeunload", (event) => {
        if (dirty) {
            event.preventDefault();
            event.returnValue = "";
        }
    });

})();