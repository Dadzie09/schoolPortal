(function () {

    const nameInput = document.getElementById("student-name");
    const sectionInput = document.getElementById("student-section");
    const classSelect = document.getElementById("student-class");
    const parentNameInput = document.getElementById("parent-name");
    const parentPhoneInput = document.getElementById("parent-phone");
    const saveBtn = document.getElementById("add-student-btn");
    const cancelBtn = document.getElementById("cancel-student-edit-btn");
    const editingText = document.getElementById("student-editing");
    const errorText = document.getElementById("student-error");
    const successText = document.getElementById("student-success");
    const filterSelect = document.getElementById("student-filter");
    const countText = document.getElementById("student-count");
    const list = document.getElementById("student-list");
    const emptyText = document.getElementById("empty-students");

    let classes = [];
    let students = [];
    let editingId = null;   // the student being edited, or null when adding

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

    function fillClassSelects() {

        const previousClass = classSelect.value;
        const previousFilter = filterSelect.value;

        // The class choice in the form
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

        if (previousClass && classes.some((c) => String(c.class_id) === previousClass)) {
            classSelect.value = previousClass;
        }

        // The filter above the list
        filterSelect.innerHTML = "";

        const all = document.createElement("option");
        all.value = "all";
        all.textContent = "All classes";
        filterSelect.appendChild(all);

        classes.forEach((c) => {
            const option = document.createElement("option");
            option.value = c.class_id;
            option.textContent = c.class_name;
            filterSelect.appendChild(option);
        });

        const inactiveOpt = document.createElement("option");
        inactiveOpt.value = "inactive";
        inactiveOpt.textContent = "Inactive / completed school";
        filterSelect.appendChild(inactiveOpt);

        if (previousFilter && Array.from(filterSelect.options).some((o) => o.value === previousFilter)) {
            filterSelect.value = previousFilter;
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

    function renderStudents() {

        list.innerHTML = "";

        const filter = filterSelect.value;

        let shown;
        if (filter === "inactive") {
            shown = students.filter((s) => s.status === "inactive");
        } else if (filter === "all") {
            shown = students.filter((s) => s.status === "active");
        } else {
            shown = students.filter((s) => s.status === "active" && String(s.class_id) === filter);
        }

        countText.textContent = shown.length === 1 ? " 1 student" : " " + shown.length + " students";

        emptyText.classList.toggle("hidden", shown.length > 0);

        shown.forEach((s) => {

            const item = document.createElement("li");
            item.className = "border rounded p-3 mb-2 bg-white";

            const row = document.createElement("div");
            row.className = "flex items-center justify-between";

            const label = document.createElement("div");
            label.className = "flex items-center gap-2";

            const name = document.createElement("span");
            name.className = "font-semibold";
            name.textContent = s.student_name;
            label.appendChild(name);

            if (s.status === "inactive") {
                const badge = document.createElement("span");
                badge.className = "bg-red-300 text-black font-bold py-0.5 px-1 rounded text-sm";
                badge.textContent = "INACTIVE";
                label.appendChild(badge);
            }

            const buttons = document.createElement("div");
            buttons.className = "flex gap-2";

            buttons.appendChild(makeButton("Edit", () => startEdit(s)));
            buttons.appendChild(makeButton(
                s.status === "active" ? "Mark inactive" : "Make active",
                () => changeStatus(s)
            ));
            buttons.appendChild(makeButton("Delete", () => deleteStudent(s)));

            row.appendChild(label);
            row.appendChild(buttons);

            const classLine = document.createElement("p");
            classLine.className = "text-zinc-500";
            classLine.textContent = s.class_name + (s.section ? " · " + s.section : "");

            const parentLine = document.createElement("p");
            parentLine.className = "text-zinc-500";
            parentLine.textContent = "Parent: " + s.parent_name + " (" + s.parent_phone + ")";

            item.appendChild(row);
            item.appendChild(classLine);
            item.appendChild(parentLine);
            list.appendChild(item);

        });

    }

    // Puts the form back to "add a new student"
    function resetForm() {

        editingId = null;

        nameInput.value = "";
        sectionInput.value = "";
        parentNameInput.value = "";
        parentPhoneInput.value = "";

        saveBtn.textContent = "Add student";

        if (cancelBtn) {
            cancelBtn.classList.add("hidden");
        }

        if (editingText) {
            editingText.textContent = "";
            editingText.classList.add("hidden");
        }

    }

    // Fills the form with a student's details so the admin can change them
    function startEdit(student) {

        clearMessages();

        editingId = student.student_id;

        nameInput.value = student.student_name;
        sectionInput.value = student.section || "";
        classSelect.value = student.class_id;
        parentNameInput.value = student.parent_name;
        parentPhoneInput.value = student.parent_phone;

        saveBtn.textContent = "Save changes";

        if (cancelBtn) {
            cancelBtn.classList.remove("hidden");
        }

        if (editingText) {
            editingText.textContent = "Editing " + student.student_name;
            editingText.classList.remove("hidden");
        }

        nameInput.scrollIntoView({ behavior: "smooth", block: "center" });
        nameInput.focus();

    }

    async function loadAll() {

        clearMessages();

        try {
            const [classesRes, studentsRes] = await Promise.all([
                fetch(API_URL + "/api/classes", { headers: authHeaders() }),
                fetch(API_URL + "/api/students", { headers: authHeaders() })
            ]);

            const classesData = await classesRes.json();
            const studentsData = await studentsRes.json();

            if (!classesRes.ok) { showError(classesData.message); return; }
            if (!studentsRes.ok) { showError(studentsData.message); return; }

            classes = classesData.classes;
            students = studentsData.students;

            fillClassSelects();
            renderStudents();

        } catch (error) {
            showError("Cannot reach the server. Is it running?");
        }

    }

    // Adds a new student, or saves changes when editing
    async function saveStudent() {

        clearMessages();

        const isEdit = editingId !== null;

        const name = nameInput.value.trim();
        const classId = Number(classSelect.value);
        const parentName = parentNameInput.value.trim();
        const phone = cleanPhone(parentPhoneInput.value);

        if (!name) {
            showError("Enter the student's full name.");
            return;
        }

        if (!classId) {
            showError("Choose a class. Add your classes in the Classes tab first.");
            return;
        }

        if (!parentName) {
            showError("Enter the parent or guardian's name.");
            return;
        }

        if (!phone) {
            showError("Enter a 10-digit phone number, like 0241234567.");
            return;
        }

        saveBtn.disabled = true;

        const result = await request(
            isEdit ? "/api/students/" + editingId : "/api/students",
            isEdit ? "PUT" : "POST",
            {
                name: name,
                section: sectionInput.value.trim(),
                classId: classId,
                parentName: parentName,
                parentPhone: phone
            }
        );

        saveBtn.disabled = false;

        if (!result) {
            return;
        }

        if (!result.ok) {
            showError(result.data.message);
            return;
        }

        let message;

        if (isEdit) {
            message = "Changes saved for " + name + ".";

            if (result.data.phoneChanged) {
                message += " The phone number changed, so open the Parents tab and create logins for the new number.";
            }
        } else if (result.data.linkedToParent) {
            message = name + " was added and linked to " + result.data.linkedToParent +
                ", who already uses that phone number.";
        } else {
            message = name + " was added.";
        }

        // Keep the class selected so many students can be added quickly
        const keepClass = classSelect.value;

        resetForm();

        classSelect.value = keepClass;

        await loadAll();

        showSuccess(message);

    }

    async function changeStatus(student) {

        clearMessages();

        const newStatus = student.status === "active" ? "inactive" : "active";

        const result = await request("/api/students/" + student.student_id + "/status", "PATCH", {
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

    async function deleteStudent(student) {

        clearMessages();

        if (!confirm("Delete " + student.student_name + "? This cannot be undone.")) {
            return;
        }

        const result = await request("/api/students/" + student.student_id, "DELETE");

        if (!result) {
            return;
        }

        if (!result.ok) {
            showError(result.data.message);
            return;
        }

        if (editingId === student.student_id) {
            resetForm();
        }

        await loadAll();

    }

    saveBtn.addEventListener("click", saveStudent);

    if (cancelBtn) {
        cancelBtn.addEventListener("click", () => {
            clearMessages();
            resetForm();
        });
    }

    filterSelect.addEventListener("change", renderStudents);

    // Load everything each time the Students tab is opened
    document.querySelector('[data-tab="students"]').addEventListener("click", loadAll);

    // ==========================================
    // CSV IMPORT (IN STUDENTS TAB)
    // ==========================================

    const templateBtn = document.getElementById("template-btn");
    const csvFileInput = document.getElementById("csv-file");
    const importSummary = document.getElementById("import-summary");
    const importPreview = document.getElementById("import-preview");
    const importBtn = document.getElementById("import-btn");
    const importError = document.getElementById("import-error");

    if (importError) importError.className = "text-red-600 mt-2";
    if (importSummary) importSummary.className = "text-emerald-800 font-semibold mb-2";

    let parsedImportRows = [];

    function parseCsvLine(line) {
        const out = [];
        let cur = "";
        let inQuotes = false;

        for (let i = 0; i < line.length; i++) {
            const ch = line[i];
            if (inQuotes) {
                if (ch === '"' && line[i + 1] === '"') {
                    cur += '"';
                    i++;
                } else if (ch === '"') {
                    inQuotes = false;
                } else {
                    cur += ch;
                }
            } else if (ch === '"') {
                inQuotes = true;
            } else if (ch === ",") {
                out.push(cur.trim());
                cur = "";
            } else {
                cur += ch;
            }
        }
        out.push(cur.trim());
        return out;
    }

    if (templateBtn) {
        templateBtn.addEventListener("click", () => {
            const sampleClass = classes.length > 0 ? classes[0].class_name : "JHS 1";
            const csv =
                "Name,student_section,class,parent_name,parent_phone\r\n" +
                "Ama Mensah,Red," + sampleClass + ",Kofi Mensah,0241234567\r\n" +
                "Kwame Boateng,Blue," + sampleClass + ",Akosua Boateng,0549876543\r\n";

            const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = "students-template.csv";
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        });
    }

    if (csvFileInput) {
        csvFileInput.addEventListener("change", async () => {
            parsedImportRows = [];
            if (importSummary) importSummary.textContent = "";
            if (importError) importError.textContent = "";
            if (importPreview) importPreview.innerHTML = "";
            if (importBtn) importBtn.classList.add("hidden");

            const file = csvFileInput.files && csvFileInput.files[0];
            if (!file) return;

            if (/\.(xlsx|xls)$/i.test(file.name)) {
                if (importError) {
                    importError.textContent =
                        "This is an Excel (" + file.name.split(".").pop() + ") file. In Excel, click File → Save As → CSV (Comma delimited) (.csv) and upload the .csv file.";
                }
                return;
            }

            const text = await file.text();
            const lines = text.split(/\r?\n/).filter((l) => l.trim() !== "");

            if (lines.length < 2) {
                if (importError) importError.textContent = "The CSV file has no student rows.";
                return;
            }

            const classByName = new Map(
                classes.map((c) => [c.class_name.trim().toLowerCase(), c])
            );

            const valid = [];
            const errors = [];

            for (let i = 1; i < lines.length; i++) {
                const cols = parseCsvLine(lines[i]);
                const rowNum = i + 1;
                const sName = (cols[0] || "").trim();
                const section = (cols[1] || "").trim();
                const cName = (cols[2] || "").trim();
                const pName = (cols[3] || "").trim();
                const rawPhone = (cols[4] || "").trim();
                const phone = cleanPhone(rawPhone);
                const matchedClass = classByName.get(cName.toLowerCase());

                if (!sName) {
                    errors.push("Row " + rowNum + ": missing student name.");
                } else if (!matchedClass) {
                    errors.push("Row " + rowNum + ': class "' + cName + '" does not match any class in the Classes tab.');
                } else if (!pName) {
                    errors.push("Row " + rowNum + ": missing parent name.");
                } else if (!phone) {
                    errors.push("Row " + rowNum + ': invalid 10-digit phone number "' + rawPhone + '".');
                } else {
                    valid.push({
                        name: sName,
                        section: section,
                        classId: matchedClass.class_id,
                        className: matchedClass.class_name,
                        parentName: pName,
                        parentPhone: phone
                    });
                }
            }

            if (errors.length > 0) {
                if (importError) importError.textContent = errors.slice(0, 5).join(" ");
                return;
            }

            parsedImportRows = valid;
            if (importSummary) {
                importSummary.textContent =
                    valid.length === 1
                        ? "1 student ready to import."
                        : valid.length + " students ready to import.";
            }

            if (importPreview) {
                const table = document.createElement("table");
                table.className = "w-full border-collapse text-sm my-3 bg-white border";
                const thead = document.createElement("thead");
                thead.innerHTML =
                    '<tr class="bg-zinc-100 text-left">' +
                    '<th class="p-2 border">Name</th>' +
                    '<th class="p-2 border">Section</th>' +
                    '<th class="p-2 border">Class</th>' +
                    '<th class="p-2 border">Parent</th>' +
                    '<th class="p-2 border">Phone</th>' +
                    "</tr>";
                table.appendChild(thead);

                const tbody = document.createElement("tbody");
                valid.slice(0, 20).forEach((r) => {
                    const tr = document.createElement("tr");
                    [r.name, r.section || "—", r.className, r.parentName, r.parentPhone].forEach((val) => {
                        const td = document.createElement("td");
                        td.className = "p-2 border";
                        td.textContent = val;
                        tr.appendChild(td);
                    });
                    tbody.appendChild(tr);
                });
                table.appendChild(tbody);
                importPreview.appendChild(table);
            }

            if (importBtn) {
                importBtn.classList.remove("hidden");
            }
        });
    }

    if (importBtn) {
        importBtn.addEventListener("click", async () => {
            if (parsedImportRows.length === 0) return;
            if (importError) importError.textContent = "";

            importBtn.disabled = true;

            const result = await request("/api/students/import", "POST", {
                students: parsedImportRows
            });

            importBtn.disabled = false;

            if (!result) return;

            if (!result.ok) {
                if (importError) importError.textContent = result.data.message;
                return;
            }

            csvFileInput.value = "";
            parsedImportRows = [];
            if (importPreview) importPreview.innerHTML = "";
            importBtn.classList.add("hidden");

            await loadAll();

            if (importSummary) {
                importSummary.textContent =
                    "Imported " + result.data.imported + " student(s)" +
                    (result.data.skipped ? " (" + result.data.skipped + " duplicate(s) skipped)." : ".");
            }
        });
    }

    // ==========================================
    // PROMOTION TAB
    // ==========================================

    const promoMapHost = document.getElementById("promo-map");
    const savePromoMapBtn = document.getElementById("save-promo-map-btn");
    const promoMapError = document.getElementById("promo-map-error");
    const promoMapSuccess = document.getElementById("promo-map-success");
    const promoPreviewHost = document.getElementById("promo-preview");
    const promoSummary = document.getElementById("promo-summary");
    const promoteBtn = document.getElementById("promote-btn");
    const promoError = document.getElementById("promo-error");
    const promoSuccess = document.getElementById("promo-success");
    const promoHistoryHost = document.getElementById("promo-history");

    if (promoMapError) promoMapError.className = "text-red-600 mt-2";
    if (promoMapSuccess) promoMapSuccess.className = "text-emerald-800 mt-2";
    if (promoError) promoError.className = "text-red-600 mt-2";
    if (promoSuccess) promoSuccess.className = "text-emerald-800 mt-2";
    if (promoSummary) promoSummary.className = "font-semibold my-3";

    let promoClasses = [];
    let promoStudents = [];

    function renderPromoMap() {
        if (!promoMapHost) return;
        promoMapHost.innerHTML = "";

        if (promoClasses.length === 0) {
            const p = document.createElement("p");
            p.className = "text-zinc-500 mt-2";
            p.textContent = "Add your classes in the Classes tab first.";
            promoMapHost.appendChild(p);
            return;
        }

        const grid = document.createElement("div");
        grid.className = "grid grid-cols-[200px_minmax(0,1fr)] items-center gap-3 mt-3 max-[860px]:grid-cols-1";

        promoClasses.forEach((c, idx) => {
            const label = document.createElement("label");
            label.className = "font-semibold";
            label.textContent = c.class_name + " goes to";

            const select = document.createElement("select");
            select.dataset.fromClassId = c.class_id;
            select.className = "w-full border rounded p-2 bg-white focus:outline focus:outline-2 focus:outline-emerald-800";

            const noneOpt = document.createElement("option");
            noneOpt.value = "";
            noneOpt.textContent = "Do not move";
            select.appendChild(noneOpt);

            promoClasses.forEach((target) => {
                if (target.class_id === c.class_id) return;
                const opt = document.createElement("option");
                opt.value = target.class_id;
                opt.textContent = target.class_name;
                select.appendChild(opt);
            });

            const gradOpt = document.createElement("option");
            gradOpt.value = "0";
            gradOpt.textContent = "Completes school (mark inactive)";
            select.appendChild(gradOpt);

            if (c.next_class_id !== null && c.next_class_id !== undefined) {
                select.value = String(c.next_class_id);
            } else if (idx + 1 < promoClasses.length) {
                select.value = String(promoClasses[idx + 1].class_id);
            } else {
                select.value = "0";
            }

            select.addEventListener("change", async () => {
                c.next_class_id = select.value === "" ? null : Number(select.value);
                renderPromoPreview();

                const selects = Array.from(promoMapHost.querySelectorAll("select[data-from-class-id]"));
                const map = selects.map((sel) => ({
                    fromClassId: Number(sel.dataset.fromClassId),
                    toClassId: sel.value === "" ? null : Number(sel.value)
                }));
                await request("/api/students/promotion-map", "PUT", { map });
            });

            c.next_class_id = select.value === "" ? null : Number(select.value);

            grid.appendChild(label);
            grid.appendChild(select);
        });

        promoMapHost.appendChild(grid);
    }

    function updatePromoSummary() {
        if (!promoSummary || !promoPreviewHost) return;
        const checked = promoPreviewHost.querySelectorAll('input[type="checkbox"]:checked').length;
        promoSummary.textContent =
            checked === 1 ? "1 student ticked to move up." : checked + " students ticked to move up.";
    }

    function renderPromoPreview() {
        if (!promoPreviewHost) return;
        promoPreviewHost.innerHTML = "";

        if (promoStudents.length === 0) {
            const p = document.createElement("p");
            p.className = "text-zinc-500";
            p.textContent = "No active students to promote.";
            promoPreviewHost.appendChild(p);
            updatePromoSummary();
            return;
        }

        const classById = new Map(promoClasses.map((c) => [c.class_id, c]));

        promoClasses.forEach((c) => {
            const inClass = promoStudents.filter((s) => s.class_id === c.class_id);
            if (inClass.length === 0) return;

            const dest = c.next_class_id;
            let destLabel = "stays in " + c.class_name;
            if (dest === 0) {
                destLabel = "completes school (marked inactive)";
            } else if (dest && classById.has(dest)) {
                destLabel = "moves to " + classById.get(dest).class_name;
            }

            const details = document.createElement("details");
            details.open = true;
            details.className = "py-3 px-4 mb-2 border rounded-lg bg-white";

            const summary = document.createElement("summary");
            summary.className = "font-semibold cursor-pointer";
            summary.textContent = c.class_name + " → " + destLabel + " (" + inClass.length + ")";
            details.appendChild(summary);

            if (dest !== null && dest !== undefined) {
                const listWrap = document.createElement("div");
                listWrap.className = "mt-2 space-y-1";

                inClass.forEach((st) => {
                    const row = document.createElement("label");
                    row.className = "flex items-center gap-2 py-1 cursor-pointer";

                    const cb = document.createElement("input");
                    cb.type = "checkbox";
                    cb.checked = true;
                    cb.value = st.student_id;
                    cb.className = "w-[18px] h-[18px] accent-emerald-800";
                    cb.addEventListener("change", updatePromoSummary);

                    const span = document.createElement("span");
                    span.textContent = st.student_name;

                    row.appendChild(cb);
                    row.appendChild(span);
                    listWrap.appendChild(row);
                });

                details.appendChild(listWrap);
            }

            promoPreviewHost.appendChild(details);
        });

        updatePromoSummary();
    }

    function renderPromoHistory(lastBatch) {
        if (!promoHistoryHost) return;
        promoHistoryHost.innerHTML = "";

        if (!lastBatch) {
            const p = document.createElement("p");
            p.className = "text-zinc-500";
            p.textContent = "No promotions have been run yet.";
            promoHistoryHost.appendChild(p);
            return;
        }

        const box = document.createElement("div");
        box.className = "border rounded p-3 bg-white";

        const dateStr = lastBatch.promoted_at
            ? new Date(lastBatch.promoted_at).toLocaleDateString()
            : "";

        const info = document.createElement("p");
        info.className = "mb-2";
        info.textContent =
            lastBatch.count + " student(s) promoted" +
            (dateStr ? " on " + dateStr : "") +
            (lastBatch.promoted_by_name ? " by " + lastBatch.promoted_by_name : "") +
            (lastBatch.reversed_at ? " (Undone)" : ".");
        box.appendChild(info);

        if (!lastBatch.reversed_at) {
            const undoBtn = makeButton("Undo this promotion", async () => {
                if (!confirm("Undo the last promotion and put those students back in their previous classes?")) {
                    return;
                }
                const res = await request("/api/students/promote/undo", "POST");
                if (!res) return;
                if (!res.ok) {
                    if (promoError) promoError.textContent = res.data.message;
                    return;
                }
                await loadPromotionTab();
                if (promoSuccess) {
                    promoSuccess.textContent = "Promotion undone (" + res.data.restored + " students restored).";
                }
            });
            box.appendChild(undoBtn);
        }

        promoHistoryHost.appendChild(box);
    }

    async function loadPromotionTab() {
        if (promoMapError) promoMapError.textContent = "";
        if (promoMapSuccess) promoMapSuccess.textContent = "";
        if (promoError) promoError.textContent = "";
        if (promoSuccess) promoSuccess.textContent = "";

        const result = await request("/api/students/promotion", "GET");
        if (!result || !result.ok) {
            if (result && promoError) promoError.textContent = result.data.message;
            return;
        }

        promoClasses = result.data.classes;
        promoStudents = result.data.students;

        renderPromoMap();
        renderPromoPreview();
        renderPromoHistory(result.data.lastBatch);
    }

    if (savePromoMapBtn) {
        savePromoMapBtn.addEventListener("click", async () => {
            if (promoMapError) promoMapError.textContent = "";
            if (promoMapSuccess) promoMapSuccess.textContent = "";

            const selects = Array.from(promoMapHost.querySelectorAll("select[data-from-class-id]"));
            const map = selects.map((sel) => ({
                fromClassId: Number(sel.dataset.fromClassId),
                toClassId: sel.value === "" ? null : Number(sel.value)
            }));

            savePromoMapBtn.disabled = true;
            const res = await request("/api/students/promotion-map", "PUT", { map });
            savePromoMapBtn.disabled = false;

            if (!res) return;
            if (!res.ok) {
                if (promoMapError) promoMapError.textContent = res.data.message;
                return;
            }
            if (promoMapSuccess) promoMapSuccess.textContent = "Promotion map saved.";
            await loadPromotionTab();
        });
    }

    if (promoteBtn) {
        promoteBtn.addEventListener("click", async () => {
            if (promoError) promoError.textContent = "";
            if (promoSuccess) promoSuccess.textContent = "";

            const selects = Array.from(promoMapHost.querySelectorAll("select[data-from-class-id]"));
            const map = selects.map((sel) => ({
                fromClassId: Number(sel.dataset.fromClassId),
                toClassId: sel.value === "" ? null : Number(sel.value)
            }));

            const checkedIds = Array.from(
                promoPreviewHost.querySelectorAll('input[type="checkbox"]:checked')
            ).map((cb) => Number(cb.value));

            if (checkedIds.length === 0) {
                if (promoError) promoError.textContent = "Tick at least one student to promote.";
                return;
            }

            if (!confirm("Promote " + checkedIds.length + " student(s) to their next class now?")) {
                return;
            }

            promoteBtn.disabled = true;

            // Save map first so what the admin sees on screen is used
            await request("/api/students/promotion-map", "PUT", { map });

            const res = await request("/api/students/promote", "POST", { studentIds: checkedIds });
            promoteBtn.disabled = false;

            if (!res) return;
            if (!res.ok) {
                if (promoError) promoError.textContent = res.data.message;
                return;
            }

            await loadPromotionTab();
            if (promoSuccess) {
                promoSuccess.textContent = res.data.promoted + " student(s) promoted.";
            }
        });
    }

    const promoTabBtn = document.querySelector('[data-tab="promotion"]');
    if (promoTabBtn) {
        promoTabBtn.addEventListener("click", loadPromotionTab);
    }

})();