// CHANGE MY PASSWORD / PIN
// Fills the password forms for admins, teachers and parents.
// Uses API_URL from script.js (loaded first).

(function () {

    const inputClass = "w-full border rounded focus:outline focus:outline-2 focus:outline-emerald-800 focus:outline-offset-2 focus:border-emerald-800 p-2";

    function buildForm(host, isPin) {

        const word = isPin ? "PIN" : "password";

        host.innerHTML = "";

        const box = document.createElement("div");
        box.className = "mt-3";

        function field(labelText, autocomplete) {

            const label = document.createElement("label");
            label.className = "block font-medium mb-2 mt-3";
            label.textContent = labelText;

            const input = document.createElement("input");
            input.type = "password";
            input.autocomplete = autocomplete;
            input.className = inputClass;

            if (isPin) {
                input.inputMode = "numeric";
                input.maxLength = 8;
            } else {
                input.maxLength = 72;
            }

            box.appendChild(label);
            box.appendChild(input);

            return input;

        }

        const currentInput = field("Current " + word, "current-password");
        const nextInput = field(isPin ? "New PIN (6 to 8 digits)" : "New password (at least 8 characters)", "new-password");
        const repeatInput = field("Repeat the new " + word, "new-password");

        const button = document.createElement("button");
        button.type = "button";
        button.textContent = "Change " + word;
        button.className = "bg-emerald-800 text-white hover:bg-emerald-900 focus:outline focus:outline-2 focus:outline-emerald-800 focus:outline-offset-2 font-medium p-2 rounded my-4";

        const errorText = document.createElement("p");
        errorText.setAttribute("role", "alert");
        errorText.className = "text-red-600";

        const successText = document.createElement("p");
        successText.setAttribute("role", "status");
        successText.className = "text-emerald-800";

        box.appendChild(button);
        box.appendChild(errorText);
        box.appendChild(successText);
        host.appendChild(box);

        function showError(message) {
            successText.textContent = "";
            errorText.textContent = message;
        }

        async function change() {

            errorText.textContent = "";
            successText.textContent = "";

            const current = currentInput.value;
            const next = nextInput.value;

            if (!current) {
                showError("Enter your current " + word + ".");
                return;
            }

            if (isPin) {
                if (!/^\d{6,8}$/.test(next)) {
                    showError("The new PIN must be 6 to 8 digits, with numbers only.");
                    return;
                }
            } else if (next.length < 8) {
                showError("The new password must be at least 8 characters.");
                return;
            }

            if (next !== repeatInput.value) {
                showError("The two new " + word + "s do not match.");
                return;
            }

            if (next === current) {
                showError("The new " + word + " must be different from the current one.");
                return;
            }

            button.disabled = true;

            try {
                const response = await fetch(API_URL + "/api/auth/change-secret", {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        "Authorization": "Bearer " + sessionStorage.getItem("token")
                    },
                    body: JSON.stringify({ current: current, next: next })
                });

                const data = await response.json();

                if (!response.ok) {
                    showError(data.message);
                    return;
                }

                currentInput.value = "";
                nextInput.value = "";
                repeatInput.value = "";

                successText.textContent = "Your " + word + " has been changed.";

            } catch (error) {
                showError("Cannot reach the server. Is it running?");
            } finally {
                button.disabled = false;
            }

        }

        button.addEventListener("click", change);

    }

    [
        ["admin-password-form", false],
        ["teacher-password-form", false],
        ["parent-password-form", true],
        ["super-password-form", false]
    ].forEach(([id, isPin]) => {

        const host = document.getElementById(id);

        if (host) {
            buildForm(host, isPin);
        }

    });

    // ---- School administrators (Account tab) ----

    const adminNameInput = document.getElementById("admin-name");
    const adminEmailInput = document.getElementById("admin-email");
    const adminPasswordInput = document.getElementById("admin-password");
    const createAdminBtn = document.getElementById("create-admin-btn");
    const adminError = document.getElementById("admin-error");
    const adminSuccess = document.getElementById("admin-success");
    const adminList = document.getElementById("admin-list");

    if (adminError) {
        adminError.className = "text-red-600 mt-2";
    }
    if (adminSuccess) {
        adminSuccess.className = "text-emerald-800 mt-2";
    }

    function authHeaders() {
        return {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + sessionStorage.getItem("token")
        };
    }

    function showAdminError(msg) {
        if (adminSuccess) adminSuccess.textContent = "";
        if (adminError) adminError.textContent = msg;
    }

    function showAdminSuccess(msg) {
        if (adminError) adminError.textContent = "";
        if (adminSuccess) adminSuccess.textContent = msg;
    }

    function makeBtn(text, onClick) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.textContent = text;
        btn.className = "border rounded py-1 px-3 hover:bg-zinc-200 bg-white font-bold text-emerald-800";
        btn.addEventListener("click", onClick);
        return btn;
    }

    function renderAdmins(admins) {
        if (!adminList) return;
        adminList.innerHTML = "";

        admins.forEach((a) => {
            const item = document.createElement("li");
            item.className = "border rounded p-3 mb-2 bg-white";

            const row = document.createElement("div");
            row.className = "flex items-center justify-between flex-wrap gap-2";

            const label = document.createElement("div");
            label.className = "flex items-center gap-2";

            const name = document.createElement("span");
            name.className = "font-semibold";
            name.textContent = a.full_name;
            label.appendChild(name);

            if (a.isMe) {
                const meBadge = document.createElement("span");
                meBadge.className = "bg-emerald-100 text-emerald-800 font-bold py-0.5 px-2 rounded text-xs";
                meBadge.textContent = "YOU";
                label.appendChild(meBadge);
            }

            if (a.status === "disabled") {
                const badge = document.createElement("span");
                badge.className = "bg-red-300 text-black font-bold py-0.5 px-1 rounded text-sm";
                badge.textContent = "DEACTIVATED";
                label.appendChild(badge);
            }

            row.appendChild(label);

            if (!a.isMe) {
                const buttons = document.createElement("div");
                buttons.className = "flex gap-2";

                buttons.appendChild(makeBtn(
                    a.status === "active" ? "Deactivate" : "Reactivate",
                    () => toggleAdminStatus(a)
                ));
                buttons.appendChild(makeBtn("Delete", () => deleteAdmin(a)));

                row.appendChild(buttons);
            }

            const email = document.createElement("p");
            email.className = "text-zinc-500";
            email.textContent = a.email;

            item.appendChild(row);
            item.appendChild(email);
            adminList.appendChild(item);
        });
    }

    async function loadAdmins() {
        if (adminError) adminError.textContent = "";
        if (adminSuccess) adminSuccess.textContent = "";

        try {
            const response = await fetch(API_URL + "/api/auth/admins", {
                headers: authHeaders()
            });
            const data = await response.json();
            if (!response.ok) {
                showAdminError(data.message || "Could not load administrators.");
                return;
            }
            renderAdmins(data.admins);
        } catch (err) {
            showAdminError("Cannot reach the server. Is it running?");
        }
    }

    async function createAdmin() {
        if (adminError) adminError.textContent = "";
        if (adminSuccess) adminSuccess.textContent = "";

        const name = adminNameInput.value.trim();
        const email = adminEmailInput.value.trim().toLowerCase();
        const password = adminPasswordInput.value;

        if (!name) {
            showAdminError("Enter the administrator's full name.");
            return;
        }
        if (!email.includes("@")) {
            showAdminError("Enter a valid email address.");
            return;
        }
        if (password.length < 8) {
            showAdminError("The temporary password must be at least 8 characters.");
            return;
        }

        createAdminBtn.disabled = true;

        try {
            const response = await fetch(API_URL + "/api/auth/admins", {
                method: "POST",
                headers: authHeaders(),
                body: JSON.stringify({ name, email, password })
            });
            const data = await response.json();
            if (!response.ok) {
                showAdminError(data.message || "Could not add the administrator.");
                return;
            }

            adminNameInput.value = "";
            adminEmailInput.value = "";
            adminPasswordInput.value = "";

            await loadAdmins();
            showAdminSuccess("Administrator added. Give " + name + " the email and temporary password.");
        } catch (err) {
            showAdminError("Cannot reach the server. Is it running?");
        } finally {
            createAdminBtn.disabled = false;
        }
    }

    async function toggleAdminStatus(admin) {
        const nextStatus = admin.status === "active" ? "disabled" : "active";
        if (nextStatus === "disabled" &&
            !confirm("Deactivate " + admin.full_name + "? They will lose access straight away.")) {
            return;
        }

        try {
            const response = await fetch(API_URL + "/api/auth/admins/" + admin.user_id + "/status", {
                method: "PATCH",
                headers: authHeaders(),
                body: JSON.stringify({ status: nextStatus })
            });
            const data = await response.json();
            if (!response.ok) {
                showAdminError(data.message || "Could not update the administrator.");
                return;
            }
            await loadAdmins();
        } catch (err) {
            showAdminError("Cannot reach the server. Is it running?");
        }
    }

    async function deleteAdmin(admin) {
        if (!confirm("Delete " + admin.full_name + "? This cannot be undone.")) {
            return;
        }

        try {
            const response = await fetch(API_URL + "/api/auth/admins/" + admin.user_id, {
                method: "DELETE",
                headers: authHeaders()
            });
            const data = await response.json();
            if (!response.ok) {
                showAdminError(data.message || "Could not delete the administrator.");
                return;
            }
            await loadAdmins();
        } catch (err) {
            showAdminError("Cannot reach the server. Is it running?");
        }
    }

    if (createAdminBtn) {
        createAdminBtn.addEventListener("click", createAdmin);
    }

    const accountTabBtn = document.querySelector('[data-tab="account"]');
    if (accountTabBtn) {
        accountTabBtn.addEventListener("click", loadAdmins);
    }

})();