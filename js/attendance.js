// TEACHER ATTENDANCE
// script.js calls loadAttendanceScreen() when a teacher signs in or refreshes the page.
(function () {

    const emptyText = document.getElementById("attendance-empty");
    const section = document.getElementById("attendance-section");
    const classSelect = document.getElementById("attendance-class");
    const dateInput = document.getElementById("attendance-date");
    const toolbar = document.getElementById("attendance-toolbar");
    const summaryText = document.getElementById("attendance-summary");
    const markAllBtn = document.getElementById("mark-all-present-btn");
    const tableWrap = document.getElementById("attendance-table-wrap");
    const saveBtn = document.getElementById("save-attendance-btn");
    const errorText = document.getElementById("attendance-error");
    const successText = document.getElementById("attendance-success");

    let classes = [];
    let students = []; // { student_id, student_name, section, status: 'present' | 'absent' | null }

    function authHeaders() {
        return {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + sessionStorage.getItem("token")
        };
    }

    function todayString() {
        const now = new Date();
        const year = now.getFullYear();
        const month = String(now.getMonth() + 1).padStart(2, "0");
        const day = String(now.getDate()).padStart(2, "0");
        return year + "-" + month + "-" + day;
    }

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

    async function request(path, method, body) {
        try {
            const response = await fetch(API_URL + path, {
                method: method || "GET",
                headers: authHeaders(),
                body: body ? JSON.stringify(body) : undefined
            });
            const data = await response.json();
            return { ok: response.ok, data: data };
        } catch (err) {
            showError("Cannot reach the server. Is it running?");
            return null;
        }
    }

    function updateSummary() {
        const total = students.length;
        const present = students.filter((s) => s.status === "present").length;
        const absent = students.filter((s) => s.status === "absent").length;
        const unmarked = total - present - absent;

        let text = total + (total === 1 ? " student" : " students") +
            " · " + present + " present · " + absent + " absent";
        if (unmarked > 0) {
            text += " · " + unmarked + " not ticked";
        }
        summaryText.textContent = text;
    }

    function styleChoiceButton(btn, type, selected) {
        if (type === "present") {
            btn.className = selected
                ? "px-3 py-1.5 rounded-lg text-xs font-semibold border border-emerald-800 bg-emerald-800 text-white transition-colors"
                : "px-3 py-1.5 rounded-lg text-xs font-semibold border border-zinc-300 bg-white hover:bg-emerald-50 text-zinc-800 transition-colors";
        } else {
            btn.className = selected
                ? "px-3 py-1.5 rounded-lg text-xs font-semibold border border-red-600 bg-red-600 text-white transition-colors"
                : "px-3 py-1.5 rounded-lg text-xs font-semibold border border-zinc-300 bg-white hover:bg-red-50 text-zinc-800 transition-colors";
        }
    }

    function renderStudents() {
        tableWrap.innerHTML = "";

        if (students.length === 0) {
            toolbar.classList.add("hidden");
            saveBtn.classList.add("hidden");
            const empty = document.createElement("p");
            empty.className = "text-sm text-zinc-600 bg-zinc-50 border border-zinc-200 rounded-xl p-4 my-3";
            empty.textContent = "No active students are enrolled in this class yet.";
            tableWrap.appendChild(empty);
            return;
        }

        toolbar.classList.remove("hidden");
        saveBtn.classList.remove("hidden");
        updateSummary();

        const table = document.createElement("table");
        table.className = "w-full border-collapse text-sm my-2";

        const thead = document.createElement("thead");
        const headRow = document.createElement("tr");
        headRow.className = "border-b border-zinc-200 text-left text-zinc-600";

        ["Student", "Attendance"].forEach((label, idx) => {
            const th = document.createElement("th");
            th.className = idx === 1 ? "py-2.5 px-2 font-semibold text-right" : "py-2.5 px-2 font-semibold";
            th.textContent = label;
            headRow.appendChild(th);
        });
        thead.appendChild(headRow);
        table.appendChild(thead);

        const tbody = document.createElement("tbody");
        tbody.className = "divide-y divide-zinc-200";

        students.forEach((student) => {
            const tr = document.createElement("tr");

            const nameTd = document.createElement("td");
            nameTd.className = "py-3 px-2 font-medium text-zinc-900";
            nameTd.textContent = student.student_name + (student.section ? " (" + student.section + ")" : "");

            const actionTd = document.createElement("td");
            actionTd.className = "py-3 px-2";

            const btnGroup = document.createElement("div");
            btnGroup.className = "flex justify-end gap-2";

            const presentBtn = document.createElement("button");
            presentBtn.type = "button";
            presentBtn.textContent = "Present";

            const absentBtn = document.createElement("button");
            absentBtn.type = "button";
            absentBtn.textContent = "Absent";

            const refreshButtons = () => {
                styleChoiceButton(presentBtn, "present", student.status === "present");
                styleChoiceButton(absentBtn, "absent", student.status === "absent");
            };

            presentBtn.addEventListener("click", () => {
                clearMessages();
                student.status = "present";
                refreshButtons();
                updateSummary();
            });

            absentBtn.addEventListener("click", () => {
                clearMessages();
                student.status = "absent";
                refreshButtons();
                updateSummary();
            });

            refreshButtons();
            btnGroup.appendChild(presentBtn);
            btnGroup.appendChild(absentBtn);
            actionTd.appendChild(btnGroup);

            tr.appendChild(nameTd);
            tr.appendChild(actionTd);
            tbody.appendChild(tr);
        });

        table.appendChild(tbody);
        tableWrap.appendChild(table);
    }

    async function loadClassAttendance() {
        clearMessages();

        const classId = Number(classSelect.value);
        const date = dateInput.value;

        if (!classId || !date) {
            students = [];
            renderStudents();
            return;
        }

        const result = await request(
            "/api/attendance?classId=" + encodeURIComponent(classId) + "&date=" + encodeURIComponent(date)
        );
        if (!result) {
            return;
        }

        if (!result.ok) {
            students = [];
            toolbar.classList.add("hidden");
            saveBtn.classList.add("hidden");
            tableWrap.innerHTML = "";
            showError(result.data.message || "Could not load attendance.");
            return;
        }

        students = result.data.students || [];
        renderStudents();
    }

    markAllBtn.addEventListener("click", () => {
        clearMessages();
        students.forEach((s) => {
            s.status = "present";
        });
        renderStudents();
    });

    saveBtn.addEventListener("click", async () => {
        clearMessages();

        const classId = Number(classSelect.value);
        const date = dateInput.value;

        if (!classId || !date) {
            showError("Choose a class and date.");
            return;
        }

        const unmarked = students.filter((s) => s.status !== "present" && s.status !== "absent");
        if (unmarked.length > 0) {
            showError("Please tick Present or Absent for every student (" + unmarked.length + " remaining).");
            return;
        }

        saveBtn.disabled = true;
        saveBtn.textContent = "Saving...";

        const result = await request("/api/attendance", "POST", {
            classId: classId,
            date: date,
            records: students.map((s) => ({
                studentId: s.student_id,
                status: s.status
            }))
        });

        saveBtn.disabled = false;
        saveBtn.textContent = "Save attendance";

        if (!result) {
            return;
        }

        if (!result.ok) {
            showError(result.data.message || "Could not save attendance.");
            return;
        }

        showSuccess("Attendance saved for " + date + ".");
    });

    classSelect.addEventListener("change", loadClassAttendance);
    dateInput.addEventListener("change", loadClassAttendance);

    window.loadAttendanceScreen = async function () {
        clearMessages();
        students = [];
        tableWrap.innerHTML = "";
        toolbar.classList.add("hidden");
        saveBtn.classList.add("hidden");

        if (!dateInput.value) {
            dateInput.value = todayString();
        }

        const result = await request("/api/attendance/classes");
        if (!result) {
            return;
        }

        if (!result.ok) {
            showError(result.data.message || "Could not load your classes.");
            return;
        }

        classes = result.data.classes || [];

        if (classes.length === 0) {
            emptyText.classList.remove("hidden");
            section.classList.add("hidden");
            return;
        }

        emptyText.classList.add("hidden");
        section.classList.remove("hidden");

        classSelect.innerHTML = "";
        classes.forEach((c) => {
            const opt = document.createElement("option");
            opt.value = c.class_id;
            opt.textContent = c.class_name;
            classSelect.appendChild(opt);
        });

        await loadClassAttendance();
    };

})();
