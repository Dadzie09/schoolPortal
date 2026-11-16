// TEACHERS TAB
// Uses API_URL from script.js (loaded first)

(function () {

    const nameInput = document.getElementById("teacher-name");
    const emailInput = document.getElementById("teacher-email");
    const passwordInput = document.getElementById("teacher-password");
    const passwordLabel = document.getElementById("teacher-password-label");
    const editingText = document.getElementById("teacher-editing");
    const classSelect = document.getElementById("assign-class");
    const subjectSelect = document.getElementById("assign-subject");
    const addAssignBtn = document.getElementById("add-assign-btn");
    const chipsBox = document.getElementById("assign-chips");
    const createBtn = document.getElementById("create-teacher-btn");
    const cancelBtn = document.getElementById("cancel-edit-btn");
    const errorText = document.getElementById("teacher-error");
    const successText = document.getElementById("teacher-success");
    const list = document.getElementById("teacher-list");
    const emptyText = document.getElementById("empty-teachers");

    let classes = [];
    let subjects = [];
    let pending = [];        // class and subject pairs shown as chips
    let editingId = null;    // the teacher being edited, or null when creating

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

    function className(id) {
        const found = classes.find((c) => c.class_id === id);
        return found ? found.class_name : "?";
    }

    function subjectName(id) {
        const found = subjects.find((s) => s.subject_id === id);
        return found ? found.subject_name : "?";
    }

    function fillClassSelect() {

        const previous = classSelect.value;

        classSelect.innerHTML = "";

        if (classes.length === 0) {
            const option = document.createElement("option");
            option.value = "";
            option.textContent = "No classes yet";
            classSelect.appendChild(option);
        }

        classes.forEach((c) => {
            const option = document.createElement("option");
            option.value = c.class_id;
            option.textContent = c.class_name;
            classSelect.appendChild(option);
        });

        // Keep the class the admin had chosen, if it still exists
        if (previous && classes.some((c) => String(c.class_id) === previous)) {
            classSelect.value = previous;
        }

        fillSubjectSelect();

    }

    // Only the subjects that the chosen class takes
    function fillSubjectSelect() {

        subjectSelect.innerHTML = "";

        const classId = Number(classSelect.value);

        const forClass = subjects.filter((s) => s.class_ids.includes(classId));

        if (forClass.length === 0) {
            const option = document.createElement("option");
            option.value = "";
            option.textContent = "No subjects for this class";
            subjectSelect.appendChild(option);
            return;
        }

        forClass.forEach((s) => {
            const option = document.createElement("option");
            option.value = s.subject_id;
            option.textContent = s.subject_name;
            subjectSelect.appendChild(option);
        });

    }

    function renderChips() {

        chipsBox.innerHTML = "";

        pending.forEach((p, index) => {

            const chip = document.createElement("span");
            chip.className = "flex items-center gap-2 border rounded py-1 px-2 bg-white";

            const label = document.createElement("span");
            label.textContent = className(p.classId) + ": " + subjectName(p.subjectId);

            const removeBtn = document.createElement("button");
            removeBtn.type = "button";
            removeBtn.textContent = "×";
            removeBtn.className = "font-bold text-emerald-800";
            removeBtn.setAttribute("aria-label", "Remove");
            removeBtn.addEventListener("click", () => {
                pending.splice(index, 1);
                renderChips();
            });

            chip.appendChild(label);
            chip.appendChild(removeBtn);
            chipsBox.appendChild(chip);

        });

    }

    function addAssignment() {

        clearMessages();

        const classId = Number(classSelect.value);
        const subjectId = Number(subjectSelect.value);

        if (!classId || !subjectId) {
            showError("Choose a class and a subject first.");
            return;
        }

        if (pending.some((p) => p.classId === classId && p.subjectId === subjectId)) {
            showError("You already added that class and subject.");
            return;
        }

        pending.push({ classId: classId, subjectId: subjectId });
        renderChips();

    }

    // Puts the form back to "create a new teacher"
    function resetForm() {

        editingId = null;

        nameInput.value = "";
        emailInput.value = "";
        passwordInput.value = "";

        pending = [];
        renderChips();

        createBtn.textContent = "Create teacher";

        if (passwordLabel) {
            passwordLabel.textContent = "Temporary password (at least 8 characters)";
        }

        if (cancelBtn) {
            cancelBtn.classList.add("hidden");
        }

        if (editingText) {
            editingText.textContent = "";
            editingText.classList.add("hidden");
        }

    }

    // Fills the form with a teacher's details so the admin can change them
    function startEdit(teacher) {

        clearMessages();

        editingId = teacher.user_id;

        nameInput.value = teacher.full_name;
        emailInput.value = teacher.email;
        passwordInput.value = "";

        pending = teacher.assignments.map((a) => ({
            classId: a.class_id,
            subjectId: a.subject_id
        }));

        renderChips();

        createBtn.textContent = "Save changes";

        if (passwordLabel) {
            passwordLabel.textContent = "New password (leave empty to keep the current one)";
        }

        if (cancelBtn) {
            cancelBtn.classList.remove("hidden");
        }

        if (editingText) {
            editingText.textContent = "Editing " + teacher.full_name;
            editingText.classList.remove("hidden");
        }

        nameInput.scrollIntoView({ behavior: "smooth", block: "center" });
        nameInput.focus();

    }

    // Groups a teacher's assignments by class: "JHS 1 (Maths, English); JHS 2 (Science)"
    function describeAssignments(assignments) {

        if (assignments.length === 0) {
            return "No classes assigned yet.";
        }

        const byClass = new Map();

        assignments.forEach((a) => {
            if (!byClass.has(a.class_name)) {
                byClass.set(a.class_name, []);
            }
            byClass.get(a.class_name).push(a.subject_name);
        });

        return "Teaches: " + Array.from(byClass.entries())
            .map(([name, subjectNames]) => name + " (" + subjectNames.join(", ") + ")")
            .join("; ");

    }

    function makeButton(text, onClick) {

        const button = document.createElement("button");
        button.type = "button";
        button.textContent = text;
        button.className = "border rounded py-1 px-3 hover:bg-zinc-200 bg-white font-bold text-emerald-800";
        button.addEventListener("click", onClick);

        return button;

    }

    function renderTeachers(teachers) {

        list.innerHTML = "";

        emptyText.classList.toggle("hidden", teachers.length > 0);

        teachers.forEach((t) => {

            const item = document.createElement("li");
            item.className = "border rounded p-3 mb-2 bg-white";

            const row = document.createElement("div");
            row.className = "flex items-center justify-between";

            const label = document.createElement("div");
            label.className = "flex items-center gap-2";

            const name = document.createElement("span");
            name.className = "font-semibold";
            name.textContent = t.full_name;
            label.appendChild(name);

            if (t.status === "disabled") {
                const badge = document.createElement("span");
                badge.className = "bg-red-300 text-black font-bold py-0.5 px-1 rounded text-sm";
                badge.textContent = "DEACTIVATED";
                label.appendChild(badge);
            }

            const buttons = document.createElement("div");
            buttons.className = "flex gap-2";

            buttons.appendChild(makeButton("Edit", () => startEdit(t)));
            buttons.appendChild(makeButton(
                t.status === "active" ? "Deactivate" : "Reactivate",
                () => changeStatus(t)
            ));
            buttons.appendChild(makeButton("Delete", () => deleteTeacher(t)));

            row.appendChild(label);
            row.appendChild(buttons);

            const email = document.createElement("p");
            email.className = "text-zinc-500";
            email.textContent = t.email;

            const teaches = document.createElement("p");
            teaches.className = "text-zinc-500";
            teaches.textContent = describeAssignments(t.assignments);

            item.appendChild(row);
            item.appendChild(email);
            item.appendChild(teaches);
            list.appendChild(item);

        });

    }

    async function loadAll() {

        clearMessages();

        try {
            const [classesRes, subjectsRes, teachersRes] = await Promise.all([
                fetch(API_URL + "/api/classes", { headers: authHeaders() }),
                fetch(API_URL + "/api/subjects", { headers: authHeaders() }),
                fetch(API_URL + "/api/teachers", { headers: authHeaders() })
            ]);

            const classesData = await classesRes.json();
            const subjectsData = await subjectsRes.json();
            const teachersData = await teachersRes.json();

            if (!classesRes.ok) { showError(classesData.message); return; }
            if (!subjectsRes.ok) { showError(subjectsData.message); return; }
            if (!teachersRes.ok) { showError(teachersData.message); return; }

            classes = classesData.classes;
            subjects = subjectsData.subjects;

            // Drop any chip whose class or subject no longer exists
            pending = pending.filter((p) =>
                classes.some((c) => c.class_id === p.classId) &&
                subjects.some((s) => s.subject_id === p.subjectId)
            );

            fillClassSelect();
            renderChips();
            renderTeachers(teachersData.teachers);

        } catch (error) {
            showError("Cannot reach the server. Is it running?");
        }

    }

    // Creates a new teacher, or saves changes when editing
    async function saveTeacher() {

        clearMessages();

        const isEdit = editingId !== null;

        const name = nameInput.value.trim();
        const email = emailInput.value.trim();
        const password = passwordInput.value;

        if (!name) {
            showError("Enter the teacher's full name.");
            return;
        }

        if (!email.includes("@")) {
            showError("Enter a valid email address.");
            return;
        }

        if (!isEdit && password.length < 8) {
            showError("The temporary password must be at least 8 characters.");
            return;
        }

        if (isEdit && password !== "" && password.length < 8) {
            showError("The new password must be at least 8 characters.");
            return;
        }

        createBtn.disabled = true;

        const result = await request(
            isEdit ? "/api/teachers/" + editingId : "/api/teachers",
            isEdit ? "PUT" : "POST",
            { name: name, email: email, password: password, assignments: pending }
        );

        createBtn.disabled = false;

        if (!result) {
            return;
        }

        if (!result.ok) {
            showError(result.data.message);
            return;
        }

        let message;

        if (!isEdit) {
            message = "Teacher created. Give " + name + " the email and temporary password.";
        } else if (password !== "") {
            message = "Changes saved. Give " + name + " the new password.";
        } else {
            message = "Changes saved for " + name + ".";
        }

        resetForm();

        await loadAll();

        showSuccess(message);

    }

    async function changeStatus(teacher) {

        clearMessages();

        const newStatus = teacher.status === "active" ? "disabled" : "active";

        if (newStatus === "disabled" &&
            !confirm("Deactivate " + teacher.full_name + "? They will lose access straight away.")) {
            return;
        }

        const result = await request("/api/teachers/" + teacher.user_id + "/status", "PATCH", {
            status: newStatus
        });

        if (!result) {
            return;
        }

        if (!result.ok) {
            showError(result.data.message);
            return;
        }

        await loadAll();

    }

    async function deleteTeacher(teacher) {

        clearMessages();

        if (!confirm("Delete " + teacher.full_name + "? This cannot be undone.")) {
            return;
        }

        const result = await request("/api/teachers/" + teacher.user_id, "DELETE");

        if (!result) {
            return;
        }

        if (!result.ok) {
            showError(result.data.message);
            return;
        }

        if (editingId === teacher.user_id) {
            resetForm();
        }

        await loadAll();

    }

    classSelect.addEventListener("change", fillSubjectSelect);
    addAssignBtn.addEventListener("click", addAssignment);
    createBtn.addEventListener("click", saveTeacher);

    if (cancelBtn) {
        cancelBtn.addEventListener("click", () => {
            clearMessages();
            resetForm();
        });
    }

    // Load everything each time the Teachers tab is opened
    document.querySelector('[data-tab="teachers"]').addEventListener("click", loadAll);

})();