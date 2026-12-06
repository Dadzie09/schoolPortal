// CLASSROOM — TEACHER PORTAL
(function () {
    const tabBtn = document.getElementById("teacher-tab-classroom");
    const scoresBtn = document.getElementById("teacher-tab-scores");
    const attBtn = document.getElementById("teacher-tab-attendance");
    const panel = document.getElementById("teacher-classroom-panel");
    const scoresPanel = document.getElementById("teacher-scores-panel");
    const attPanel = document.getElementById("teacher-attendance-panel");

    if (!tabBtn || !panel) return;

    const ACTIVE_TAB = "bg-emerald-800 text-white font-semibold text-sm py-2 px-4 rounded-lg transition-colors";
    const INACTIVE_TAB = "border border-zinc-300 bg-white hover:bg-zinc-100 text-zinc-800 font-semibold text-sm py-2 px-4 rounded-lg transition-colors";
    const INPUT_CLS = "w-full border border-zinc-300 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-800";

    let assignments = []; // teacher's class-subject assignments
    let assignmentsLoaded = false;
    let activeSubTab = sessionStorage.getItem("classroomSubTab") || "notes"; // 'notes' | 'create' | 'submissions'
    let builderQuestions = [];
    let currentSubmissionsData = null;

    function authHeaders(isJson) {
        const h = { "Authorization": "Bearer " + sessionStorage.getItem("token") };
        if (isJson) h["Content-Type"] = "application/json";
        return h;
    }

    async function api(path, method, body) {
        try {
            const opts = { method: method || "GET", headers: authHeaders(Boolean(body)) };
            if (body) opts.body = JSON.stringify(body);
            const res = await fetch(API_URL + "/api/classroom" + path, opts);
            const data = await res.json();
            return { ok: res.ok, data };
        } catch (err) {
            return { ok: false, data: { message: "Cannot reach the server. Is it running?" } };
        }
    }

    function fmtDate(val) {
        if (!val) return "-";
        const d = new Date(val);
        return Number.isNaN(d.getTime()) ? String(val) : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
    }

    function fmtBytes(bytes) {
        if (!bytes) return "";
        if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + " KB";
        return (bytes / (1024 * 1024)).toFixed(1) + " MB";
    }

    function buildFooter() {
        const p = document.createElement("p");
        p.className = "mt-8 pt-4 border-t border-zinc-200 text-xs text-zinc-500 text-center";
        p.textContent = "The school is responsible for how tests and assignment are supervised. The portal only provides the tool.";
        return p;
    }

    async function openClassroomPanel() {
        if (!window.SCHOOL_CLASSROOM_ENABLED) return;
        sessionStorage.setItem("teacherTab", "classroom");
        if (scoresPanel) scoresPanel.classList.add("hidden");
        if (attPanel) attPanel.classList.add("hidden");
        panel.classList.remove("hidden");

        if (scoresBtn) scoresBtn.className = INACTIVE_TAB;
        if (attBtn) attBtn.className = INACTIVE_TAB;
        tabBtn.className = ACTIVE_TAB;

        if (!assignmentsLoaded) {
            panel.innerHTML = '<p class="text-sm text-zinc-500">Loading Classroom...</p>';
            await window.loadTeacherClassroom();
        }

        renderShell();
    }

    tabBtn.addEventListener("click", openClassroomPanel);

    function renderShell() {
        panel.innerHTML = "";

        if (assignments.length === 0) {
            const empty = document.createElement("p");
            empty.className = "text-sm text-zinc-600 bg-zinc-50 border border-zinc-200 rounded-xl p-4";
            empty.textContent = "No classes have been assigned to you yet. Ask the school admin.";
            panel.appendChild(empty);
            panel.appendChild(buildFooter());
            return;
        }

        const subBar = document.createElement("div");
        subBar.className = "flex flex-wrap gap-2 mb-5";

        [
            { id: "notes", label: "Notes (PDF)" },
            { id: "create", label: "Create Assignment" },
            { id: "submissions", label: "Submissions" }
        ].forEach((t) => {
            const b = document.createElement("button");
            b.type = "button";
            b.textContent = t.label;
            b.className = activeSubTab === t.id ? ACTIVE_TAB : INACTIVE_TAB;
            b.addEventListener("click", () => {
                activeSubTab = t.id;
                sessionStorage.setItem("classroomSubTab", t.id);
                renderShell();
            });
            subBar.appendChild(b);
        });

        panel.appendChild(subBar);

        const body = document.createElement("div");
        panel.appendChild(body);

        if (activeSubTab === "notes") renderNotesTab(body);
        else if (activeSubTab === "create") renderCreateTab(body);
        else renderSubmissionsTab(body);

        panel.appendChild(buildFooter());
    }

    function makeAssignmentSelect() {
        const sel = document.createElement("select");
        sel.className = INPUT_CLS;
        assignments.forEach((a) => {
            const opt = document.createElement("option");
            opt.value = a.class_id + "-" + a.subject_id;
            opt.textContent = a.class_name + " · " + a.subject_name;
            sel.appendChild(opt);
        });
        return sel;
    }

    // ---------- 1. NOTES (PDF) ----------
    function renderNotesTab(host) {
        const card = document.createElement("div");
        card.className = "border border-zinc-200 rounded-xl p-4 bg-zinc-50/60 space-y-3";

        const heading = document.createElement("h3");
        heading.className = "font-bold text-base text-zinc-900";
        heading.textContent = "Upload Class Note (PDF only, max 10 MB)";
        card.appendChild(heading);

        const classSel = makeAssignmentSelect();
        const titleIn = document.createElement("input");
        titleIn.type = "text";
        titleIn.placeholder = "Note title (e.g. Algebra Basics)";
        titleIn.className = INPUT_CLS;

        const instrIn = document.createElement("textarea");
        instrIn.rows = 2;
        instrIn.placeholder = "Instructions for students (e.g. Read pages 1-4 before Friday)";
        instrIn.className = INPUT_CLS;

        const fileIn = document.createElement("input");
        fileIn.type = "file";
        fileIn.accept = "application/pdf,.pdf";
        fileIn.className = "block text-sm text-zinc-700";

        const uploadBtn = document.createElement("button");
        uploadBtn.type = "button";
        uploadBtn.textContent = "Upload PDF Note";
        uploadBtn.className = "bg-emerald-800 hover:bg-emerald-900 text-white font-semibold text-sm py-2 px-4 rounded-lg transition-colors";

        const errP = document.createElement("p");
        errP.className = "text-sm text-red-600 font-medium";
        const okP = document.createElement("p");
        okP.className = "text-sm text-emerald-800 font-medium";

        card.appendChild(classSel);
        card.appendChild(titleIn);
        card.appendChild(instrIn);
        card.appendChild(fileIn);
        card.appendChild(uploadBtn);
        card.appendChild(errP);
        card.appendChild(okP);
        host.appendChild(card);

        const listTitle = document.createElement("h4");
        listTitle.className = "font-bold text-sm text-zinc-800 mt-6 mb-2";
        listTitle.textContent = "Uploaded Notes (Current Term)";
        host.appendChild(listTitle);

        const listBox = document.createElement("div");
        listBox.className = "space-y-2";
        host.appendChild(listBox);

        async function loadNotes() {
            const [classId, subjectId] = classSel.value.split("-").map(Number);
            listBox.innerHTML = "";
            const res = await api("/teacher/notes?classId=" + classId + "&subjectId=" + subjectId);
            if (!res.ok) {
                errP.textContent = res.data.message;
                return;
            }
            const notes = res.data.notes || [];
            if (notes.length === 0) {
                const empty = document.createElement("p");
                empty.className = "text-sm text-zinc-500";
                empty.textContent = "No PDF notes uploaded for this subject yet.";
                listBox.appendChild(empty);
                return;
            }

            notes.forEach((n) => {
                const row = document.createElement("div");
                row.className = "flex items-center justify-between gap-3 flex-wrap border border-zinc-200 rounded-lg p-3 bg-white";

                const info = document.createElement("div");
                const t = document.createElement("p");
                t.className = "font-semibold text-sm text-zinc-900";
                t.textContent = n.title + " (" + fmtBytes(n.file_size) + ")";
                info.appendChild(t);

                if (n.instructions) {
                    const ins = document.createElement("p");
                    ins.className = "text-xs text-zinc-600 mt-0.5";
                    ins.textContent = n.instructions;
                    info.appendChild(ins);
                }

                const btns = document.createElement("div");
                btns.className = "flex gap-2";

                const dlBtn = document.createElement("button");
                dlBtn.type = "button";
                dlBtn.textContent = "Download";
                dlBtn.className = "border border-zinc-300 rounded-lg py-1 px-3 text-xs font-semibold hover:bg-zinc-100";
                dlBtn.addEventListener("click", () => downloadPdfWithAuth(n.note_id, n.file_name, errP));

                const delBtn = document.createElement("button");
                delBtn.type = "button";
                delBtn.textContent = "Delete";
                delBtn.className = "border border-red-200 rounded-lg py-1 px-3 text-xs font-semibold text-red-700 hover:bg-red-50";
                delBtn.addEventListener("click", async () => {
                    if (!confirm('Delete "' + n.title + '"?')) return;
                    const dRes = await api("/teacher/notes/" + n.note_id, "DELETE");
                    if (!dRes.ok) { errP.textContent = dRes.data.message; return; }
                    okP.textContent = "Note deleted.";
                    loadNotes();
                });

                btns.appendChild(dlBtn);
                btns.appendChild(delBtn);
                row.appendChild(info);
                row.appendChild(btns);
                listBox.appendChild(row);
            });
        }

        uploadBtn.addEventListener("click", async () => {
            errP.textContent = "";
            okP.textContent = "";
            const [classId, subjectId] = classSel.value.split("-").map(Number);
            const title = titleIn.value.trim();
            const file = fileIn.files && fileIn.files[0];

            if (!title) { errP.textContent = "Enter a note title."; return; }
            if (!file) { errP.textContent = "Choose a PDF file."; return; }
            if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf") {
                errP.textContent = "Only PDF files are allowed. Videos cannot be uploaded.";
                return;
            }
            if (file.size > 10 * 1024 * 1024) {
                errP.textContent = "PDF file must be 10 MB or smaller.";
                return;
            }

            const form = new FormData();
            form.append("classId", classId);
            form.append("subjectId", subjectId);
            form.append("title", title);
            form.append("instructions", instrIn.value.trim());
            form.append("pdf", file);

            uploadBtn.disabled = true;
            uploadBtn.textContent = "Uploading...";

            try {
                const res = await fetch(API_URL + "/api/classroom/teacher/notes", {
                    method: "POST",
                    headers: { "Authorization": "Bearer " + sessionStorage.getItem("token") },
                    body: form
                });
                const data = await res.json();
                if (!res.ok) {
                    errP.textContent = data.message || "Upload failed.";
                } else {
                    titleIn.value = "";
                    instrIn.value = "";
                    fileIn.value = "";
                    okP.textContent = "PDF note uploaded.";
                    await loadNotes();
                }
            } catch (e) {
                errP.textContent = "Cannot reach the server.";
            } finally {
                uploadBtn.disabled = false;
                uploadBtn.textContent = "Upload PDF Note";
            }
        });

        classSel.addEventListener("change", loadNotes);
        loadNotes();
    }

    async function downloadPdfWithAuth(noteId, fileName, errEl) {
        try {
            const res = await fetch(API_URL + "/api/classroom/notes/" + noteId + "/download", {
                headers: { "Authorization": "Bearer " + sessionStorage.getItem("token") }
            });
            if (!res.ok) {
                const data = await res.json();
                if (errEl) errEl.textContent = data.message || "Could not download PDF.";
                return;
            }
            const blob = await res.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = fileName || "note.pdf";
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        } catch (err) {
            if (errEl) errEl.textContent = "Could not download PDF.";
        }
    }

    // ---------- 2. CREATE ASSIGNMENT ----------
    function renderCreateTab(host) {
        if (builderQuestions.length === 0) {
            builderQuestions = [{ type: "mc", text: "", optionA: "", optionB: "", optionC: "", optionD: "", correctOption: "", marks: 1 }];
        }

        const card = document.createElement("div");
        card.className = "border border-zinc-200 rounded-xl p-4 bg-zinc-50/60 space-y-3";

        const heading = document.createElement("h3");
        heading.className = "font-bold text-base text-zinc-900";
        heading.textContent = "Create Quiz / Assignment";
        card.appendChild(heading);

        const classSel = makeAssignmentSelect();
        const titleIn = document.createElement("input");
        titleIn.type = "text";
        titleIn.placeholder = "Title (e.g. Grammar Quiz 1)";
        titleIn.className = INPUT_CLS;

        const instrIn = document.createElement("textarea");
        instrIn.rows = 2;
        instrIn.placeholder = "Instructions for students";
        instrIn.className = INPUT_CLS;

        const rowGrid = document.createElement("div");
        rowGrid.className = "grid grid-cols-2 gap-3 max-[600px]:grid-cols-1";

        const dueWrap = document.createElement("div");
        const dueLbl = document.createElement("label");
        dueLbl.className = "block text-xs font-semibold text-zinc-700 mb-1";
        dueLbl.textContent = "Deadline (Date & Time)";
        const dueIn = document.createElement("input");
        dueIn.type = "datetime-local";
        dueIn.className = INPUT_CLS;
        dueWrap.appendChild(dueLbl);
        dueWrap.appendChild(dueIn);

        const attWrap = document.createElement("div");
        const attLbl = document.createElement("label");
        attLbl.className = "block text-xs font-semibold text-zinc-700 mb-1";
        attLbl.textContent = "Attempts allowed";
        const attSel = document.createElement("select");
        attSel.className = INPUT_CLS;
        [["1", "1 attempt"], ["2", "2 attempts"]].forEach(([v, t]) => {
            const o = document.createElement("option");
            o.value = v;
            o.textContent = t;
            attSel.appendChild(o);
        });
        attWrap.appendChild(attLbl);
        attWrap.appendChild(attSel);

        rowGrid.appendChild(dueWrap);
        rowGrid.appendChild(attWrap);

        const revLbl = document.createElement("label");
        revLbl.className = "flex items-center gap-2 text-sm font-medium text-zinc-800 cursor-pointer";
        const revCb = document.createElement("input");
        revCb.type = "checkbox";
        revCb.className = "w-4 h-4 accent-emerald-800";
        revLbl.appendChild(revCb);
        revLbl.appendChild(document.createTextNode("Show answer review to students immediately after submit (you can toggle this later)"));

        const qListHost = document.createElement("div");
        qListHost.className = "space-y-3 mt-3";

        function renderBuilderQuestions() {
            qListHost.innerHTML = "";
            builderQuestions.forEach((q, idx) => {
                const qBox = document.createElement("div");
                qBox.className = "border border-zinc-200 rounded-lg p-3 bg-white space-y-2";

                const qHead = document.createElement("div");
                qHead.className = "flex items-center justify-between gap-2";

                const qBadge = document.createElement("span");
                qBadge.className = "text-xs font-bold uppercase tracking-wide " + (q.type === "mc" ? "text-emerald-800" : "text-amber-700");
                qBadge.textContent = "Q" + (idx + 1) + " · " + (q.type === "mc" ? "Multiple Choice (Correct answer required)" : "Written Answer");

                const qActions = document.createElement("div");
                qActions.className = "flex items-center gap-2";

                const marksIn = document.createElement("input");
                marksIn.type = "number";
                marksIn.min = "0.5";
                marksIn.step = "0.5";
                marksIn.value = q.marks;
                marksIn.className = "w-20 border border-zinc-300 rounded px-2 py-1 text-xs";
                marksIn.title = "Marks";
                marksIn.addEventListener("input", () => { q.marks = marksIn.value; });

                const marksLbl = document.createElement("span");
                marksLbl.className = "text-xs text-zinc-600";
                marksLbl.textContent = "Marks:";

                const rmBtn = document.createElement("button");
                rmBtn.type = "button";
                rmBtn.textContent = "Remove";
                rmBtn.className = "text-xs text-red-700 font-semibold hover:underline";
                rmBtn.addEventListener("click", () => {
                    builderQuestions.splice(idx, 1);
                    renderBuilderQuestions();
                });

                qActions.appendChild(marksLbl);
                qActions.appendChild(marksIn);
                if (builderQuestions.length > 1) qActions.appendChild(rmBtn);
                qHead.appendChild(qBadge);
                qHead.appendChild(qActions);
                qBox.appendChild(qHead);

                const qText = document.createElement("textarea");
                qText.rows = 2;
                qText.placeholder = "Type question " + (idx + 1) + "...";
                qText.value = q.text;
                qText.className = INPUT_CLS;
                qText.addEventListener("input", () => { q.text = qText.value; });
                qBox.appendChild(qText);

                if (q.type === "mc") {
                    const optsGrid = document.createElement("div");
                    optsGrid.className = "grid grid-cols-2 gap-2 max-[600px]:grid-cols-1";
                    ["A", "B", "C", "D"].forEach((letter) => {
                        const key = "option" + letter;
                        const optIn = document.createElement("input");
                        optIn.type = "text";
                        optIn.placeholder = "Option " + letter + (letter === "C" || letter === "D" ? " (optional)" : " (required)");
                        optIn.value = q[key] || "";
                        optIn.className = INPUT_CLS;
                        optIn.addEventListener("input", () => { q[key] = optIn.value; });
                        optsGrid.appendChild(optIn);
                    });
                    qBox.appendChild(optsGrid);

                    const ansRow = document.createElement("div");
                    ansRow.className = "flex items-center gap-3 flex-wrap pt-1";
                    const ansLbl = document.createElement("span");
                    ansLbl.className = "text-xs font-semibold text-zinc-700";
                    ansLbl.textContent = "Correct answer (required):";
                    ansRow.appendChild(ansLbl);

                    ["a", "b", "c", "d"].forEach((k) => {
                        const lbl = document.createElement("label");
                        lbl.className = "flex items-center gap-1 text-xs font-semibold cursor-pointer";
                        const rb = document.createElement("input");
                        rb.type = "radio";
                        rb.name = "correct-q-" + idx;
                        rb.value = k;
                        rb.checked = q.correctOption === k;
                        rb.addEventListener("change", () => { q.correctOption = k; });
                        lbl.appendChild(rb);
                        lbl.appendChild(document.createTextNode(k.toUpperCase()));
                        ansRow.appendChild(lbl);
                    });
                    qBox.appendChild(ansRow);
                }

                qListHost.appendChild(qBox);
            });
        }

        const addBtns = document.createElement("div");
        addBtns.className = "flex flex-wrap gap-2";

        const addMcBtn = document.createElement("button");
        addMcBtn.type = "button";
        addMcBtn.textContent = "+ Add Multiple Choice";
        addMcBtn.className = INACTIVE_TAB;
        addMcBtn.addEventListener("click", () => {
            builderQuestions.push({ type: "mc", text: "", optionA: "", optionB: "", optionC: "", optionD: "", correctOption: "", marks: 1 });
            renderBuilderQuestions();
        });

        const addWrBtn = document.createElement("button");
        addWrBtn.type = "button";
        addWrBtn.textContent = "+ Add Written Question";
        addWrBtn.className = INACTIVE_TAB;
        addWrBtn.addEventListener("click", () => {
            builderQuestions.push({ type: "written", text: "", marks: 5 });
            renderBuilderQuestions();
        });

        const sendBtn = document.createElement("button");
        sendBtn.type = "button";
        sendBtn.textContent = "Send Assignment to Class";
        sendBtn.className = "bg-emerald-800 hover:bg-emerald-900 text-white font-semibold text-sm py-2 px-5 rounded-lg transition-colors";

        addBtns.appendChild(addMcBtn);
        addBtns.appendChild(addWrBtn);

        const errP = document.createElement("p");
        errP.className = "text-sm text-red-600 font-medium";
        const okP = document.createElement("p");
        okP.className = "text-sm text-emerald-800 font-medium";

        card.appendChild(classSel);
        card.appendChild(titleIn);
        card.appendChild(instrIn);
        card.appendChild(rowGrid);
        card.appendChild(revLbl);
        card.appendChild(qListHost);
        card.appendChild(addBtns);
        card.appendChild(sendBtn);
        card.appendChild(errP);
        card.appendChild(okP);
        host.appendChild(card);

        renderBuilderQuestions();

        const sentTitle = document.createElement("h4");
        sentTitle.className = "font-bold text-sm text-zinc-800 mt-6 mb-2";
        sentTitle.textContent = "Sent Assignments (Current Term)";
        host.appendChild(sentTitle);

        const sentList = document.createElement("div");
        sentList.className = "space-y-2";
        host.appendChild(sentList);

        async function loadSent() {
            const [classId, subjectId] = classSel.value.split("-").map(Number);
            sentList.innerHTML = "";
            const res = await api("/teacher/quizzes?classId=" + classId + "&subjectId=" + subjectId);
            if (!res.ok) return;
            const list = res.data.quizzes || [];
            if (list.length === 0) {
                const p = document.createElement("p");
                p.className = "text-sm text-zinc-500";
                p.textContent = "No assignments sent for this subject yet.";
                sentList.appendChild(p);
                return;
            }
            list.forEach((q) => {
                const row = document.createElement("div");
                row.className = "flex items-center justify-between gap-3 flex-wrap border border-zinc-200 rounded-lg p-3 bg-white";

                const info = document.createElement("div");
                const t = document.createElement("p");
                t.className = "font-semibold text-sm text-zinc-900";
                t.textContent = q.title + " · " + q.question_count + " Qs · " + q.submitted_count + " submitted";
                const meta = document.createElement("p");
                meta.className = "text-xs text-zinc-500";
                meta.textContent = "Due: " + fmtDate(q.due_at_iso) + " · Max attempts: " + q.max_attempts;
                info.appendChild(t);
                info.appendChild(meta);

                const btns = document.createElement("div");
                btns.className = "flex gap-2";

                const revBtn = document.createElement("button");
                revBtn.type = "button";
                revBtn.textContent = q.show_review ? "Review: ON" : "Review: OFF";
                revBtn.className = q.show_review
                    ? "rounded-lg py-1 px-3 text-xs font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200"
                    : "rounded-lg py-1 px-3 text-xs font-semibold bg-zinc-100 text-zinc-700 border border-zinc-300";
                revBtn.addEventListener("click", async () => {
                    const rRes = await api("/teacher/quizzes/" + q.assignment_id + "/review", "PATCH", { showReview: !q.show_review });
                    if (rRes.ok) loadSent();
                });

                const delBtn = document.createElement("button");
                delBtn.type = "button";
                delBtn.textContent = "Delete";
                delBtn.className = "border border-red-200 rounded-lg py-1 px-3 text-xs font-semibold text-red-700 hover:bg-red-50";
                delBtn.addEventListener("click", async () => {
                    if (!confirm('Delete assignment "' + q.title + '" and all student submissions for it?')) return;
                    const dRes = await api("/teacher/quizzes/" + q.assignment_id, "DELETE");
                    if (dRes.ok) loadSent();
                });

                btns.appendChild(revBtn);
                btns.appendChild(delBtn);
                row.appendChild(info);
                row.appendChild(btns);
                sentList.appendChild(row);
            });
        }

        sendBtn.addEventListener("click", async () => {
            errP.textContent = "";
            okP.textContent = "";
            const [classId, subjectId] = classSel.value.split("-").map(Number);

            if (!titleIn.value.trim()) { errP.textContent = "Enter an assignment title."; return; }
            if (!dueIn.value) { errP.textContent = "Choose a deadline date and time."; return; }

            const dueIso = new Date(dueIn.value).toISOString();
            sendBtn.disabled = true;
            sendBtn.textContent = "Sending...";

            const res = await api("/teacher/quizzes", "POST", {
                classId,
                subjectId,
                title: titleIn.value.trim(),
                instructions: instrIn.value.trim(),
                dueAt: dueIso,
                maxAttempts: Number(attSel.value),
                showReview: revCb.checked,
                questions: builderQuestions
            });

            sendBtn.disabled = false;
            sendBtn.textContent = "Send Assignment to Class";

            if (!res.ok) {
                errP.textContent = res.data.message || "Could not send assignment.";
                return;
            }

            titleIn.value = "";
            instrIn.value = "";
            dueIn.value = "";
            revCb.checked = false;
            builderQuestions = [{ type: "mc", text: "", optionA: "", optionB: "", optionC: "", optionD: "", correctOption: "", marks: 1 }];
            renderBuilderQuestions();
            okP.textContent = "Assignment sent!";
            loadSent();
        });

        classSel.addEventListener("change", loadSent);
        loadSent();
    }

    // ---------- 3. SUBMISSIONS ----------
    function renderSubmissionsTab(host) {
        const topGrid = document.createElement("div");
        topGrid.className = "grid grid-cols-2 gap-3 mb-4 max-[600px]:grid-cols-1";

        const classSel = makeAssignmentSelect();
        const quizSel = document.createElement("select");
        quizSel.className = INPUT_CLS;

        topGrid.appendChild(classSel);
        topGrid.appendChild(quizSel);
        host.appendChild(topGrid);

        const controlsBar = document.createElement("div");
        controlsBar.className = "hidden flex items-center justify-between gap-3 flex-wrap mb-4 bg-zinc-50 border border-zinc-200 rounded-lg px-3.5 py-2.5";
        host.appendChild(controlsBar);

        const errP = document.createElement("p");
        errP.className = "text-sm text-red-600 font-medium mb-2";
        host.appendChild(errP);

        const contentHost = document.createElement("div");
        host.appendChild(contentHost);

        async function loadQuizDropdown() {
            const [classId, subjectId] = classSel.value.split("-").map(Number);
            quizSel.innerHTML = "";
            controlsBar.classList.add("hidden");
            contentHost.innerHTML = "";
            errP.textContent = "";

            const res = await api("/teacher/quizzes?classId=" + classId + "&subjectId=" + subjectId);
            if (!res.ok) { errP.textContent = res.data.message; return; }
            const quizzes = res.data.quizzes || [];

            if (quizzes.length === 0) {
                const opt = document.createElement("option");
                opt.value = "";
                opt.textContent = "No assignments yet";
                quizSel.appendChild(opt);
                return;
            }

            quizzes.forEach((q) => {
                const opt = document.createElement("option");
                opt.value = q.assignment_id;
                opt.textContent = q.title + " (" + q.submitted_count + " submitted)";
                quizSel.appendChild(opt);
            });

            await loadSubmissions();
        }

        async function loadSubmissions() {
            const quizId = Number(quizSel.value);
            contentHost.innerHTML = "";
            controlsBar.innerHTML = "";
            controlsBar.classList.add("hidden");
            errP.textContent = "";
            if (!quizId) return;

            const res = await api("/teacher/quizzes/" + quizId + "/submissions");
            if (!res.ok) { errP.textContent = res.data.message; return; }

            currentSubmissionsData = res.data;
            const a = res.data.assignment;
            const students = res.data.students || [];

            controlsBar.classList.remove("hidden");

            const revBtn = document.createElement("button");
            revBtn.type = "button";
            revBtn.textContent = a.show_review ? "Show review: ON" : "Show review: OFF";
            revBtn.className = a.show_review
                ? "rounded-lg py-1.5 px-3 text-xs font-semibold bg-emerald-800 text-white"
                : "rounded-lg py-1.5 px-3 text-xs font-semibold bg-white border border-zinc-300 text-zinc-800";
            revBtn.addEventListener("click", async () => {
                const rRes = await api("/teacher/quizzes/" + a.assignment_id + "/review", "PATCH", { showReview: !a.show_review });
                if (rRes.ok) loadSubmissions();
            });

            const csvBtn = document.createElement("button");
            csvBtn.type = "button";
            csvBtn.textContent = "Download Marks (CSV)";
            csvBtn.className = INACTIVE_TAB;
            csvBtn.addEventListener("click", downloadMarksCsv);

            controlsBar.appendChild(revBtn);
            controlsBar.appendChild(csvBtn);

            if (students.length === 0) {
                const p = document.createElement("p");
                p.className = "text-sm text-zinc-500";
                p.textContent = "No active students in this class.";
                contentHost.appendChild(p);
                return;
            }

            const wrap = document.createElement("div");
            wrap.style.overflowX = "auto";

            const table = document.createElement("table");
            table.className = "w-full border-collapse text-sm";

            const thead = document.createElement("thead");
            const hRow = document.createElement("tr");
            hRow.className = "border-b border-zinc-200 text-left text-zinc-600";
            ["Student", "Started / Finished", "MC (Auto)", "Written", "Total", "Actions"].forEach((t) => {
                const th = document.createElement("th");
                th.className = "py-2 px-2 font-semibold";
                th.textContent = t;
                hRow.appendChild(th);
            });
            thead.appendChild(hRow);
            table.appendChild(thead);

            const tbody = document.createElement("tbody");
            tbody.className = "divide-y divide-zinc-200";

            students.forEach((st) => {
                const tr = document.createElement("tr");
                const att = st.attempt;

                const tdName = document.createElement("td");
                tdName.className = "py-2.5 px-2 font-medium text-zinc-900";
                tdName.textContent = st.student_name;

                const tdTime = document.createElement("td");
                tdTime.className = "py-2.5 px-2 text-xs text-zinc-600";
                if (!att) {
                    tdTime.textContent = "Not started";
                } else if (att.status === "in_progress") {
                    tdTime.textContent = "Started: " + fmtDate(att.started_at) + " (In progress)";
                } else {
                    tdTime.textContent = "Start: " + fmtDate(att.started_at) + " · End: " + fmtDate(att.submitted_at);
                }

                const tdMc = document.createElement("td");
                tdMc.className = "py-2.5 px-2";
                tdMc.textContent = att && att.status === "submitted" && a.max_mc > 0 ? att.mc_score + " / " + a.max_mc : "-";

                const tdWr = document.createElement("td");
                tdWr.className = "py-2.5 px-2";
                if (!a.has_written) {
                    tdWr.textContent = "-";
                } else if (!att || att.status !== "submitted") {
                    tdWr.textContent = "-";
                } else if (!att.written_graded) {
                    const markBtn = document.createElement("button");
                    markBtn.type = "button";
                    markBtn.textContent = "Needs mark";
                    markBtn.className = "bg-amber-100 text-amber-800 border border-amber-300 rounded px-2 py-1 text-xs font-semibold hover:bg-amber-200";
                    markBtn.addEventListener("click", () => openWrittenMarker(att.attempt_id, a.assignment_id));
                    tdWr.appendChild(markBtn);
                } else {
                    const editBtn = document.createElement("button");
                    editBtn.type = "button";
                    editBtn.textContent = att.written_score + " / " + a.max_written;
                    editBtn.className = "text-emerald-800 font-semibold underline text-xs";
                    editBtn.addEventListener("click", () => openWrittenMarker(att.attempt_id, a.assignment_id));
                    tdWr.appendChild(editBtn);
                }

                const tdTot = document.createElement("td");
                tdTot.className = "py-2.5 px-2 font-bold";
                tdTot.textContent = att && att.status === "submitted" ? att.total_score + " / " + a.max_total : "-";

                const tdAct = document.createElement("td");
                tdAct.className = "py-2.5 px-2";
                const reopenBtn = document.createElement("button");
                reopenBtn.type = "button";
                reopenBtn.textContent = "Reopen";
                reopenBtn.className = "border border-zinc-300 rounded px-2.5 py-1 text-xs font-semibold hover:bg-zinc-100";
                reopenBtn.addEventListener("click", () => openReopenBox(a.assignment_id, st));
                tdAct.appendChild(reopenBtn);

                tr.appendChild(tdName);
                tr.appendChild(tdTime);
                tr.appendChild(tdMc);
                tr.appendChild(tdWr);
                tr.appendChild(tdTot);
                tr.appendChild(tdAct);
                tbody.appendChild(tr);
            });

            table.appendChild(tbody);
            wrap.appendChild(table);
            contentHost.appendChild(wrap);
        }

        async function openWrittenMarker(attemptId) {
            contentHost.innerHTML = "";
            errP.textContent = "";

            const res = await api("/teacher/attempts/" + attemptId + "/written");
            if (!res.ok) { errP.textContent = res.data.message; return; }

            const backBtn = document.createElement("button");
            backBtn.type = "button";
            backBtn.textContent = "← Back to Submissions";
            backBtn.className = INACTIVE_TAB + " mb-4";
            backBtn.addEventListener("click", loadSubmissions);
            contentHost.appendChild(backBtn);

            const att = res.data.attempt;
            const head = document.createElement("div");
            head.className = "mb-4";
            const h = document.createElement("h4");
            h.className = "font-bold text-base text-zinc-900";
            h.textContent = "Mark Written Answers · " + att.student_name;
            const sub = document.createElement("p");
            sub.className = "text-xs text-zinc-600";
            sub.textContent = "MC Score (Auto-graded): " + att.mc_score + " · Started: " + fmtDate(att.started_at) + " · Finished: " + fmtDate(att.submitted_at);
            head.appendChild(h);
            head.appendChild(sub);
            contentHost.appendChild(head);

            const inputs = [];
            const qList = document.createElement("div");
            qList.className = "space-y-3";

            res.data.questions.forEach((q) => {
                const box = document.createElement("div");
                box.className = "border border-zinc-200 rounded-lg p-3.5 bg-white space-y-2";

                const qt = document.createElement("p");
                qt.className = "font-semibold text-sm text-zinc-900";
                qt.textContent = "Q" + q.sort_order + " (Max " + q.max_marks + " marks): " + q.question_text;

                const ansBox = document.createElement("div");
                ansBox.className = "bg-zinc-50 border border-zinc-200 rounded p-2.5 text-sm text-zinc-800 whitespace-pre-wrap";
                ansBox.textContent = q.written_text || "(No answer typed)";

                const markRow = document.createElement("div");
                markRow.className = "flex items-center gap-2";
                const mLbl = document.createElement("label");
                mLbl.className = "text-xs font-semibold text-zinc-700";
                mLbl.textContent = "Give mark (out of " + q.max_marks + "):";
                const mIn = document.createElement("input");
                mIn.type = "number";
                mIn.min = "0";
                mIn.max = String(q.max_marks);
                mIn.step = "0.5";
                mIn.value = q.marks_awarded !== null ? String(q.marks_awarded) : "";
                mIn.className = "w-24 border border-zinc-300 rounded px-2.5 py-1 text-sm";
                inputs.push({ questionId: q.question_id, input: mIn });

                markRow.appendChild(mLbl);
                markRow.appendChild(mIn);
                box.appendChild(qt);
                box.appendChild(ansBox);
                box.appendChild(markRow);
                qList.appendChild(box);
            });

            contentHost.appendChild(qList);

            const saveBtn = document.createElement("button");
            saveBtn.type = "button";
            saveBtn.textContent = "Save Marks";
            saveBtn.className = "mt-4 bg-emerald-800 hover:bg-emerald-900 text-white font-semibold text-sm py-2 px-5 rounded-lg";
            saveBtn.addEventListener("click", async () => {
                errP.textContent = "";
                const grades = inputs.map((item) => ({
                    questionId: item.questionId,
                    marks: Number(item.input.value)
                }));
                const gRes = await api("/teacher/attempts/" + attemptId + "/grade", "POST", { grades });
                if (!gRes.ok) { errP.textContent = gRes.data.message; return; }
                loadSubmissions();
            });
            contentHost.appendChild(saveBtn);
        }

        function openReopenBox(assignmentId, st) {
            contentHost.innerHTML = "";
            errP.textContent = "";

            const backBtn = document.createElement("button");
            backBtn.type = "button";
            backBtn.textContent = "← Back to Submissions";
            backBtn.className = INACTIVE_TAB + " mb-4";
            backBtn.addEventListener("click", loadSubmissions);
            contentHost.appendChild(backBtn);

            const box = document.createElement("div");
            box.className = "border border-zinc-200 rounded-xl p-4 bg-zinc-50 space-y-3 max-w-md";

            const h = document.createElement("h4");
            h.className = "font-bold text-base text-zinc-900";
            h.textContent = "Reopen for " + st.student_name;

            const dLbl = document.createElement("label");
            dLbl.className = "block text-xs font-semibold text-zinc-700";
            dLbl.textContent = "New deadline for this student";

            const dIn = document.createElement("input");
            dIn.type = "datetime-local";
            dIn.className = INPUT_CLS;

            const extLbl = document.createElement("label");
            extLbl.className = "flex items-center gap-2 text-sm text-zinc-800 cursor-pointer";
            const extCb = document.createElement("input");
            extCb.type = "checkbox";
            extCb.checked = true;
            extCb.className = "w-4 h-4 accent-emerald-800";
            extLbl.appendChild(extCb);
            extLbl.appendChild(document.createTextNode("Allow 1 extra attempt (if they already submitted)"));

            const saveBtn = document.createElement("button");
            saveBtn.type = "button";
            saveBtn.textContent = "Reopen Assignment";
            saveBtn.className = "bg-emerald-800 hover:bg-emerald-900 text-white font-semibold text-sm py-2 px-4 rounded-lg";
            saveBtn.addEventListener("click", async () => {
                errP.textContent = "";
                if (!dIn.value) { errP.textContent = "Choose a new deadline date and time."; return; }
                const rRes = await api("/teacher/quizzes/" + assignmentId + "/reopen", "POST", {
                    studentId: st.student_id,
                    reopenUntil: new Date(dIn.value).toISOString(),
                    extraAttempt: extCb.checked
                });
                if (!rRes.ok) { errP.textContent = rRes.data.message; return; }
                loadSubmissions();
            });

            box.appendChild(h);
            box.appendChild(dLbl);
            box.appendChild(dIn);
            box.appendChild(extLbl);
            box.appendChild(saveBtn);
            contentHost.appendChild(box);
        }

        function downloadMarksCsv() {
            if (!currentSubmissionsData) return;
            const a = currentSubmissionsData.assignment;
            const lines = [["Student", "Status", "Started", "Submitted", "MC Score", "Written Score", "Total Score", "Max Total"].join(",")];
            (currentSubmissionsData.students || []).forEach((st) => {
                const att = st.attempt;
                const esc = (v) => '"' + String(v === null || v === undefined ? "" : v).replace(/"/g, '""') + '"';
                lines.push([
                    esc(st.student_name),
                    esc(att ? att.status : "not_submitted"),
                    esc(att ? fmtDate(att.started_at) : ""),
                    esc(att && att.submitted_at ? fmtDate(att.submitted_at) : ""),
                    esc(att && att.status === "submitted" ? att.mc_score : ""),
                    esc(att && att.status === "submitted" && att.written_graded ? att.written_score : ""),
                    esc(att && att.status === "submitted" ? att.total_score : ""),
                    esc(a.max_total)
                ].join(","));
            });
            const blob = new Blob([lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = (a.title || "marks").replace(/[^a-z0-9_-]+/gi, "_") + ".csv";
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);
        }

        classSel.addEventListener("change", loadQuizDropdown);
        quizSel.addEventListener("change", loadSubmissions);
        loadQuizDropdown();
    }

    window.loadTeacherClassroom = async function () {
        if (!window.SCHOOL_CLASSROOM_ENABLED) return;
        const res = await api("/teacher/assignments");
        if (res.ok) {
            assignments = res.data.assignments || [];
            assignmentsLoaded = true;
        }
    };
})();
