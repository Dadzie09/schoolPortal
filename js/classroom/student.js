// CLASSROOM — STUDENT / PARENT PORTAL
(function () {
    const section = document.getElementById("parent-classroom-section");
    const resultsPanel = document.getElementById("parent-results-panel");
    const tabResultsBtn = document.getElementById("parent-tab-results");
    const tabClassroomBtn = document.getElementById("parent-tab-classroom");
    if (!section) return;

    const BTN_PRIMARY = "bg-emerald-800 hover:bg-emerald-900 text-white font-semibold text-sm py-2 px-4 rounded-lg transition-colors";
    const BTN_OUTLINE = "border border-zinc-300 bg-white hover:bg-zinc-100 text-zinc-800 font-semibold text-sm py-2 px-4 rounded-lg transition-colors";

    let children = [];
    let childrenLoaded = false;
    let selectedStudent = null;
    let selectedSubject = null;
    let activeAttempt = null;
    let currentQIndex = 0;
    let saveTimer = null;
    let deadlineTimer = null;
    let renderSeq = 0;

    function switchParentView(view) {
        if (!window.SCHOOL_CLASSROOM_ENABLED) {
            section.classList.add("hidden");
            if (resultsPanel) resultsPanel.classList.remove("hidden");
            return;
        }
        sessionStorage.setItem("parentTab", view);
        const showClassroom = view === "classroom";
        section.classList.toggle("hidden", !showClassroom);
        if (resultsPanel) resultsPanel.classList.toggle("hidden", showClassroom);
        if (tabResultsBtn) tabResultsBtn.className = showClassroom ? BTN_OUTLINE : BTN_PRIMARY;
        if (tabClassroomBtn) tabClassroomBtn.className = showClassroom ? BTN_PRIMARY : BTN_OUTLINE;

        if (showClassroom) {
            if (!childrenLoaded) {
                section.innerHTML = '<p class="text-sm text-zinc-500">Loading Classroom...</p>';
                window.loadStudentClassroom(true);
            } else if (!activeAttempt && !selectedSubject) {
                renderSubjects();
            }
        }
    }

    if (tabResultsBtn && tabClassroomBtn) {
        tabResultsBtn.addEventListener("click", () => switchParentView("results"));
        tabClassroomBtn.addEventListener("click", () => switchParentView("classroom"));
    }

    async function api(path, method, body) {
        try {
            const headers = { "Authorization": "Bearer " + sessionStorage.getItem("token") };
            if (body) headers["Content-Type"] = "application/json";
            const res = await fetch(API_URL + "/api/classroom" + path, {
                method: method || "GET",
                headers,
                body: body ? JSON.stringify(body) : undefined
            });
            const data = await res.json();
            return { ok: res.ok, data };
        } catch (err) {
            return { ok: false, data: { message: "Cannot reach the server. Check your internet and try again." } };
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

    function appendFooter() {
        const p = document.createElement("p");
        p.className = "mt-8 pt-4 border-t border-zinc-200 text-xs text-zinc-500 text-center";
        p.textContent = "The school is responsible for how tests and assignment are supervised. The portal only provides the tool.";
        section.appendChild(p);
    }

    async function downloadPdf(noteId, fileName, errEl) {
        try {
            const res = await fetch(API_URL + "/api/classroom/notes/" + noteId + "/download", {
                headers: { "Authorization": "Bearer " + sessionStorage.getItem("token") }
            });
            if (!res.ok) {
                const d = await res.json();
                if (errEl) errEl.textContent = d.message || "Could not download PDF.";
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
        } catch (e) {
            if (errEl) errEl.textContent = "Could not download PDF.";
        }
    }

    function renderHeader(titleText) {
        const h = document.createElement("h2");
        h.className = "text-base font-bold text-zinc-900 mb-3";
        h.textContent = titleText;
        section.appendChild(h);

        if (children.length > 1 && !activeAttempt) {
            const switcher = document.createElement("div");
            switcher.className = "flex flex-wrap gap-2 mb-4";
            children.forEach((c) => {
                const b = document.createElement("button");
                b.type = "button";
                b.textContent = c.student_name + " (" + c.class_name + ")";
                b.className = selectedStudent && selectedStudent.student_id === c.student_id ? BTN_PRIMARY : BTN_OUTLINE;
                b.addEventListener("click", () => {
                    selectedStudent = c;
                    selectedSubject = null;
                    renderSubjects();
                });
                switcher.appendChild(b);
            });
            section.appendChild(switcher);
        }
    }

    // ---------- 1. SUBJECT CARDS ----------
    async function renderSubjects() {
        const seq = ++renderSeq;
        section.innerHTML = "";
        activeAttempt = null;
        selectedSubject = null;
        renderHeader("Classroom");

        if (!selectedStudent) {
            const p = document.createElement("p");
            p.className = "text-sm text-zinc-500";
            p.textContent = "No active students linked to your account.";
            section.appendChild(p);
            appendFooter();
            return;
        }

        const errP = document.createElement("p");
        errP.className = "text-sm text-red-600 font-medium mb-2";
        section.appendChild(errP);

        const res = await api("/student/" + selectedStudent.student_id + "/subjects");
        if (seq !== renderSeq) return;
        if (!res.ok) {
            errP.textContent = res.data.message;
            appendFooter();
            return;
        }

        const subjects = res.data.subjects || [];
        if (subjects.length === 0) {
            const p = document.createElement("p");
            p.className = "text-sm text-zinc-500";
            p.textContent = "No subjects set up for " + selectedStudent.class_name + " yet.";
            section.appendChild(p);
            appendFooter();
            return;
        }

        const grid = document.createElement("div");
        grid.className = "grid grid-cols-2 gap-3 max-[600px]:grid-cols-1";

        subjects.forEach((sub) => {
            const card = document.createElement("button");
            card.type = "button";
            card.className = "text-left border border-zinc-200 border-l-4 border-l-emerald-800 rounded-xl p-4 bg-white hover:shadow-md transition-all";

            const name = document.createElement("p");
            name.className = "font-bold text-base text-zinc-900";
            name.textContent = sub.subject_name;

            const badge = document.createElement("p");
            badge.className = "text-xs font-semibold mt-1 " + ((sub.notes_count + sub.assignments_count) > 0 ? "text-emerald-800" : "text-zinc-500");
            const parts = [];
            if (sub.assignments_count > 0) parts.push(sub.assignments_count + (sub.assignments_count === 1 ? " Assignment" : " Assignments"));
            if (sub.notes_count > 0) parts.push(sub.notes_count + (sub.notes_count === 1 ? " Note" : " Notes"));
            badge.textContent = parts.length > 0 ? parts.join(" · ") : "No work posted yet";

            card.appendChild(name);
            card.appendChild(badge);
            card.addEventListener("click", () => {
                selectedSubject = sub;
                renderSubjectItems();
            });
            grid.appendChild(card);
        });

        section.appendChild(grid);
        appendFooter();
    }

    // ---------- 2. SUBJECT ITEMS (NOTES + ASSIGNMENTS) ----------
    async function renderSubjectItems() {
        const seq = ++renderSeq;
        section.innerHTML = "";
        activeAttempt = null;
        renderHeader("Classroom · " + selectedSubject.subject_name);

        const backBtn = document.createElement("button");
        backBtn.type = "button";
        backBtn.textContent = "← Back to Subjects";
        backBtn.className = BTN_OUTLINE + " mb-4";
        backBtn.addEventListener("click", renderSubjects);
        section.appendChild(backBtn);

        const errP = document.createElement("p");
        errP.className = "text-sm text-red-600 font-medium mb-2";
        section.appendChild(errP);

        const res = await api("/student/" + selectedStudent.student_id + "/subject/" + selectedSubject.subject_id);
        if (seq !== renderSeq) return;
        if (!res.ok) {
            errP.textContent = res.data.message;
            appendFooter();
            return;
        }

        const notes = res.data.notes || [];
        const assignments = res.data.assignments || [];

        // Notes section
        const nTitle = document.createElement("h3");
        nTitle.className = "font-bold text-sm text-zinc-800 mb-2";
        nTitle.textContent = "Class Notes (PDF)";
        section.appendChild(nTitle);

        if (notes.length === 0) {
            const p = document.createElement("p");
            p.className = "text-sm text-zinc-500 mb-5";
            p.textContent = "No notes uploaded yet.";
            section.appendChild(p);
        } else {
            const nList = document.createElement("div");
            nList.className = "space-y-3 mb-6";
            notes.forEach((n) => {
                const card = document.createElement("div");
                card.className = "border border-zinc-200 rounded-xl p-4 bg-white flex items-center justify-between gap-3 flex-wrap";

                const info = document.createElement("div");
                const t = document.createElement("p");
                t.className = "font-bold text-sm text-zinc-900";
                t.textContent = n.title + " (" + fmtBytes(n.file_size) + ")";
                info.appendChild(t);

                if (n.instructions) {
                    const ins = document.createElement("p");
                    ins.className = "text-sm text-zinc-600 mt-1";
                    ins.textContent = "Instructions: " + n.instructions;
                    info.appendChild(ins);
                }

                const dlBtn = document.createElement("button");
                dlBtn.type = "button";
                dlBtn.textContent = "Download PDF";
                dlBtn.className = BTN_PRIMARY;
                dlBtn.addEventListener("click", () => downloadPdf(n.note_id, n.file_name, errP));

                card.appendChild(info);
                card.appendChild(dlBtn);
                nList.appendChild(card);
            });
            section.appendChild(nList);
        }

        // Assignments section
        const aTitle = document.createElement("h3");
        aTitle.className = "font-bold text-sm text-zinc-800 mb-2";
        aTitle.textContent = "Assignments & Quizzes";
        section.appendChild(aTitle);

        if (assignments.length === 0) {
            const p = document.createElement("p");
            p.className = "text-sm text-zinc-500";
            p.textContent = "No assignments posted yet.";
            section.appendChild(p);
        } else {
            const aList = document.createElement("div");
            aList.className = "space-y-3";
            assignments.forEach((a) => {
                const card = document.createElement("div");
                card.className = "border border-zinc-200 rounded-xl p-4 bg-white space-y-2";

                const top = document.createElement("div");
                top.className = "flex items-center justify-between gap-2 flex-wrap";
                const t = document.createElement("p");
                t.className = "font-bold text-base text-zinc-900";
                t.textContent = a.title;

                const statusPill = document.createElement("span");
                if (a.is_past_due) {
                    statusPill.className = "bg-zinc-100 text-zinc-600 text-xs font-semibold px-2.5 py-0.5 rounded-full";
                    statusPill.textContent = "Past due";
                } else if (a.reopened) {
                    statusPill.className = "bg-amber-100 text-amber-800 text-xs font-semibold px-2.5 py-0.5 rounded-full";
                    statusPill.textContent = "Reopened · Due " + fmtDate(a.due_at);
                } else {
                    statusPill.className = "bg-emerald-100 text-emerald-800 text-xs font-semibold px-2.5 py-0.5 rounded-full";
                    statusPill.textContent = "Due " + fmtDate(a.due_at);
                }
                top.appendChild(t);
                top.appendChild(statusPill);
                card.appendChild(top);

                if (a.instructions) {
                    const ins = document.createElement("p");
                    ins.className = "text-sm text-zinc-700 bg-zinc-50 border border-zinc-100 rounded-lg p-2.5";
                    ins.textContent = "Instructions: " + a.instructions;
                    card.appendChild(ins);
                }

                const meta = document.createElement("p");
                meta.className = "text-xs text-zinc-500";
                meta.textContent = "Attempts used: " + a.attempts_used + " / " + a.max_attempts;
                card.appendChild(meta);

                const actions = document.createElement("div");
                actions.className = "flex flex-wrap gap-2 pt-1";

                if (a.can_continue || a.can_start) {
                    const startBtn = document.createElement("button");
                    startBtn.type = "button";
                    startBtn.textContent = a.can_continue ? "Continue Assignment" : "Start Assignment";
                    startBtn.className = BTN_PRIMARY;
                    startBtn.addEventListener("click", () => startAssignment(a.assignment_id, errP));
                    actions.appendChild(startBtn);
                }

                if (a.latest_submitted) {
                    if (a.show_review) {
                        const revBtn = document.createElement("button");
                        revBtn.type = "button";
                        revBtn.textContent = "View Review (Score: " + a.latest_submitted.total_score + ")";
                        revBtn.className = BTN_OUTLINE;
                        revBtn.addEventListener("click", () => renderReview(a.assignment_id));
                        actions.appendChild(revBtn);
                    } else {
                        const waitP = document.createElement("span");
                        waitP.className = "text-xs font-medium text-zinc-600 self-center";
                        waitP.textContent = "Submitted · Waiting for teacher to release review.";
                        actions.appendChild(waitP);
                    }
                }

                card.appendChild(actions);
                aList.appendChild(card);
            });
            section.appendChild(aList);
        }

        appendFooter();
    }

    // ---------- 3. ONE QUESTION AT A TIME + AUTO-SAVE ----------
    async function startAssignment(assignmentId, errP) {
        if (errP) errP.textContent = "";
        const res = await api("/student/" + selectedStudent.student_id + "/assignments/" + assignmentId + "/start", "POST");
        if (!res.ok) {
            if (errP) errP.textContent = res.data.message;
            return;
        }
        activeAttempt = res.data;
        currentQIndex = 0;
        renderQuestionScreen();
    }

    async function saveCurrentAnswer(q, selectedOption, writtenText, statusEl) {
        if (statusEl) statusEl.textContent = "Saving...";
        const res = await api(
            "/student/" + selectedStudent.student_id + "/attempts/" + activeAttempt.attempt_id + "/answer",
            "PUT",
            {
                questionId: q.question_id,
                selectedOption: selectedOption || null,
                writtenText: writtenText !== undefined ? writtenText : null
            }
        );
        if (statusEl) {
            statusEl.textContent = res.ok ? "Saved" : (res.data.message || "Could not save");
        }
    }

    function renderQuestionScreen() {
        section.innerHTML = "";
        const qs = activeAttempt.questions || [];
        const q = qs[currentQIndex];

        const top = document.createElement("div");
        top.className = "flex items-center justify-between gap-2 flex-wrap mb-3";
        const h = document.createElement("h2");
        h.className = "font-bold text-base text-zinc-900";
        h.textContent = activeAttempt.title + " · Question " + (currentQIndex + 1) + " of " + qs.length;
        const saveStat = document.createElement("span");
        saveStat.className = "text-xs text-zinc-500 font-medium";
        top.appendChild(h);
        top.appendChild(saveStat);
        section.appendChild(top);

        if (activeAttempt.instructions) {
            const ins = document.createElement("p");
            ins.className = "text-xs text-zinc-600 bg-zinc-50 border border-zinc-200 rounded-lg p-2.5 mb-4";
            ins.textContent = activeAttempt.instructions;
            section.appendChild(ins);
        }

        const qCard = document.createElement("div");
        qCard.className = "border border-zinc-200 rounded-xl p-4 bg-white space-y-3";

        const qText = document.createElement("p");
        qText.className = "font-semibold text-base text-zinc-900";
        qText.textContent = q.text + " (" + q.marks + (q.marks === 1 ? " mark" : " marks") + ")";
        qCard.appendChild(qText);

        if (q.type === "mc") {
            const optWrap = document.createElement("div");
            optWrap.className = "space-y-2";
            q.options.forEach((opt) => {
                const btn = document.createElement("button");
                btn.type = "button";
                const isSel = q.selected_option === opt.key;
                btn.className = isSel
                    ? "w-full text-left border-2 border-emerald-800 bg-emerald-50 rounded-lg px-3.5 py-2.5 text-sm font-semibold text-zinc-900"
                    : "w-full text-left border border-zinc-300 bg-white hover:bg-zinc-50 rounded-lg px-3.5 py-2.5 text-sm text-zinc-800";
                btn.textContent = opt.text;
                btn.addEventListener("click", () => {
                    q.selected_option = opt.key;
                    renderQuestionScreen();
                    saveCurrentAnswer(q, opt.key, null, saveStat);
                });
                optWrap.appendChild(btn);
            });
            qCard.appendChild(optWrap);
        } else {
            const ta = document.createElement("textarea");
            ta.rows = 4;
            ta.placeholder = "Type your answer here...";
            ta.value = q.written_text || "";
            ta.className = "w-full border border-zinc-300 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-800";
            ta.addEventListener("input", () => {
                q.written_text = ta.value;
                clearTimeout(saveTimer);
                saveStat.textContent = "Typing...";
                saveTimer = setTimeout(() => {
                    saveCurrentAnswer(q, null, ta.value, saveStat);
                }, 600);
            });
            qCard.appendChild(ta);
        }

        section.appendChild(qCard);

        const errP = document.createElement("p");
        errP.className = "text-sm text-red-600 font-medium mt-3";
        section.appendChild(errP);

        const nav = document.createElement("div");
        nav.className = "flex items-center justify-between gap-2 flex-wrap mt-4";

        const leftBtns = document.createElement("div");
        leftBtns.className = "flex gap-2";

        if (currentQIndex > 0) {
            const prevBtn = document.createElement("button");
            prevBtn.type = "button";
            prevBtn.textContent = "← Previous";
            prevBtn.className = BTN_OUTLINE;
            prevBtn.addEventListener("click", () => {
                currentQIndex--;
                renderQuestionScreen();
            });
            leftBtns.appendChild(prevBtn);
        }

        if (currentQIndex < qs.length - 1) {
            const nextBtn = document.createElement("button");
            nextBtn.type = "button";
            nextBtn.textContent = "Next →";
            nextBtn.className = BTN_PRIMARY;
            nextBtn.addEventListener("click", () => {
                currentQIndex++;
                renderQuestionScreen();
            });
            leftBtns.appendChild(nextBtn);
        }

        nav.appendChild(leftBtns);

        const submitBtn = document.createElement("button");
        submitBtn.type = "button";
        submitBtn.textContent = "Submit Assignment";
        submitBtn.className = BTN_PRIMARY;

        function checkDeadlineLive() {
            if (!activeAttempt || !activeAttempt.due_at) return false;
            const past = Date.now() > new Date(activeAttempt.due_at).getTime();
            if (past) {
                submitBtn.classList.add("hidden");
                errP.textContent = "The deadline has passed. Submission is closed.";
            }
            return past;
        }

        clearInterval(deadlineTimer);
        if (!checkDeadlineLive()) {
            deadlineTimer = setInterval(checkDeadlineLive, 5000);
        }

        submitBtn.addEventListener("click", async () => {
            if (checkDeadlineLive()) return;
            if (!confirm("Submit your assignment now? You cannot change answers after submitting.")) return;
            submitBtn.disabled = true;
            submitBtn.textContent = "Submitting...";
            clearTimeout(saveTimer);
            clearInterval(deadlineTimer);
            if (q.type === "written") {
                await saveCurrentAnswer(q, null, q.written_text || "", saveStat);
            }
            const sRes = await api(
                "/student/" + selectedStudent.student_id + "/attempts/" + activeAttempt.attempt_id + "/submit",
                "POST"
            );
            submitBtn.disabled = false;
            submitBtn.textContent = "Submit Assignment";
            if (!sRes.ok) {
                errP.textContent = sRes.data.message || "Could not submit.";
                return;
            }
            const aid = activeAttempt.assignment_id;
            activeAttempt = null;
            if (sRes.data.show_review) {
                renderReview(aid);
            } else {
                renderSubjectItems();
            }
        });
        nav.appendChild(submitBtn);
        section.appendChild(nav);

        appendFooter();
    }

    // ---------- 4. REVIEW (ONLY WHEN RELEASED) ----------
    async function renderReview(assignmentId) {
        section.innerHTML = "";
        renderHeader("Assignment Review");

        const backBtn = document.createElement("button");
        backBtn.type = "button";
        backBtn.textContent = "← Back to Subject";
        backBtn.className = BTN_OUTLINE + " mb-4";
        backBtn.addEventListener("click", renderSubjectItems);
        section.appendChild(backBtn);

        const res = await api("/student/" + selectedStudent.student_id + "/assignments/" + assignmentId + "/review");
        if (!res.ok) {
            const p = document.createElement("p");
            p.className = "text-sm text-zinc-600";
            p.textContent = res.data.message;
            section.appendChild(p);
            appendFooter();
            return;
        }

        const att = res.data.attempt;
        const summary = document.createElement("div");
        summary.className = "border border-emerald-200 bg-emerald-50 rounded-xl p-4 mb-4 space-y-1";
        const sc = document.createElement("p");
        sc.className = "font-bold text-base text-emerald-900";
        sc.textContent = res.data.title + " · Total Score: " + att.total_score + " / " + att.max_total;
        const tm = document.createElement("p");
        tm.className = "text-xs text-zinc-600";
        tm.textContent = "Started: " + fmtDate(att.started_at) + " · Submitted: " + fmtDate(att.submitted_at);
        summary.appendChild(sc);
        summary.appendChild(tm);
        section.appendChild(summary);

        const qList = document.createElement("div");
        qList.className = "space-y-3";
        (res.data.questions || []).forEach((q) => {
            const box = document.createElement("div");
            box.className = "border border-zinc-200 rounded-xl p-3.5 bg-white space-y-1.5";
            const qt = document.createElement("p");
            qt.className = "font-semibold text-sm text-zinc-900";
            qt.textContent = "Q" + q.sort_order + ": " + q.text;
            box.appendChild(qt);

            if (q.type === "mc") {
                const picked = q.options.find((o) => o.key === q.selected_option);
                const corr = q.options.find((o) => o.key === q.correct_option);
                const ansP = document.createElement("p");
                ansP.className = "text-xs font-semibold " + (q.is_correct ? "text-emerald-800" : "text-red-600");
                ansP.textContent = "Your answer: " + (picked ? picked.text : "None") + (q.is_correct ? " ✓" : " ✗");
                box.appendChild(ansP);
                if (!q.is_correct && corr) {
                    const cP = document.createElement("p");
                    cP.className = "text-xs text-zinc-600";
                    cP.textContent = "Correct answer: " + corr.text;
                    box.appendChild(cP);
                }
            } else {
                const wrP = document.createElement("p");
                wrP.className = "text-xs text-zinc-700 bg-zinc-50 p-2 rounded";
                wrP.textContent = "Your answer: " + (q.written_text || "(blank)");
                const mkP = document.createElement("p");
                mkP.className = "text-xs font-semibold text-emerald-800";
                mkP.textContent = q.marks_awarded !== null ? "Mark: " + q.marks_awarded + " / " + q.marks : "Pending teacher mark";
                box.appendChild(wrP);
                box.appendChild(mkP);
            }

            qList.appendChild(box);
        });
        section.appendChild(qList);
        appendFooter();
    }

    window.loadStudentClassroom = async function (forceOpen) {
        if (!window.SCHOOL_CLASSROOM_ENABLED) {
            section.classList.add("hidden");
            return;
        }
        const res = await api("/student/children");
        if (!res.ok) return;
        children = res.data.children || [];
        childrenLoaded = true;
        selectedStudent = children[0] || null;
        selectedSubject = null;

        if (forceOpen || sessionStorage.getItem("parentTab") === "classroom") {
            activeAttempt = null;
            switchParentView("classroom");
            
        } else {
            switchParentView("results");
        }
    };

    document.addEventListener("visibilitychange", () => {
        const parentScreen = document.getElementById("parent-screen");
        if (
            document.visibilityState === "visible" &&
            window.SCHOOL_CLASSROOM_ENABLED &&
            parentScreen &&
            !parentScreen.classList.contains("hidden") &&
            !section.classList.contains("hidden") &&
            !activeAttempt &&
            selectedStudent
        ) {
            if (selectedSubject) {
                renderSubjectItems();
            } else {
                renderSubjects();
            }
        }
    });
})();
