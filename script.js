let currentUser = null;
let currentQuiz = null;
let timerInterval = null;


/* =========================================================
   DOM ELEMENTS
========================================================= */

const loginSection =
    document.getElementById("loginSection");

const registerSection =
    document.getElementById("registerSection");

const dashboardSection =
    document.getElementById("dashboardSection");

const quizSection =
    document.getElementById("quizSection");

const resultSection =
    document.getElementById("resultSection");

const adminSection =
    document.getElementById("adminSection");

const logoutBtn =
    document.getElementById("logoutBtn");

const userInfo =
    document.getElementById("userInfo");


/* =========================================================
   PAGE LOAD
========================================================= */

document.addEventListener("DOMContentLoaded", async () => {
    await checkUser();
});


/* =========================================================
   CHECK LOGIN
========================================================= */

async function checkUser() {
    try {
        const response = await fetch("/api/me");

        const data = await response.json();

        if (data.user) {
            currentUser = data.user;

            showLoggedInUI();
        } else {
            showLogin();
        }
    } catch (error) {
        console.error(error);
    }
}


/* =========================================================
   LOGIN
========================================================= */

document
    .getElementById("loginForm")
    .addEventListener("submit", async (event) => {

        event.preventDefault();

        const email =
            document.getElementById("loginEmail").value;

        const password =
            document.getElementById("loginPassword").value;

        const message =
            document.getElementById("loginMessage");

        try {
            const response = await fetch(
                "/api/login",
                {
                    method: "POST",

                    headers: {
                        "Content-Type":
                            "application/json"
                    },

                    body: JSON.stringify({
                        email,
                        password
                    })
                }
            );

            const data = await response.json();

            if (!response.ok) {
                message.textContent =
                    data.error || "Login failed.";

                message.className = "error";

                return;
            }

            currentUser = data.user;

            message.textContent =
                "Login successful.";

            message.className = "success";

            showLoggedInUI();

        } catch (error) {
            message.textContent =
                "Server error.";

            message.className = "error";
        }
    });


/* =========================================================
   REGISTER
========================================================= */

document
    .getElementById("registerForm")
    .addEventListener("submit", async (event) => {

        event.preventDefault();

        const name =
            document.getElementById("registerName").value;

        const email =
            document.getElementById("registerEmail").value;

        const password =
            document.getElementById("registerPassword").value;

        const message =
            document.getElementById("registerMessage");

        try {
            const response = await fetch(
                "/api/register",
                {
                    method: "POST",

                    headers: {
                        "Content-Type":
                            "application/json"
                    },

                    body: JSON.stringify({
                        name,
                        email,
                        password
                    })
                }
            );

            const data = await response.json();

            if (!response.ok) {
                message.textContent =
                    data.error || "Registration failed.";

                message.className = "error";

                return;
            }

            message.textContent =
                "Registration successful. Please login.";

            message.className = "success";

            document
                .getElementById("registerForm")
                .reset();

        } catch (error) {
            message.textContent =
                "Server error.";

            message.className = "error";
        }
    });


/* =========================================================
   SHOW LOGIN
========================================================= */

function showLogin() {

    hideAllSections();

    loginSection.classList.remove("hidden");

    logoutBtn.classList.add("hidden");

    userInfo.textContent = "";
}


/* =========================================================
   SHOW REGISTER
========================================================= */

function showRegister() {

    hideAllSections();

    registerSection.classList.remove("hidden");
}


/* =========================================================
   SHOW LOGGED-IN UI
========================================================= */

function showLoggedInUI() {

    logoutBtn.classList.remove("hidden");

    userInfo.textContent =
        `Welcome, ${currentUser.name}`;

    showDashboard();

    if (currentUser.role === "admin") {
        adminSection.classList.remove("hidden");

        loadAdminResults();
    }
}


/* =========================================================
   SHOW DASHBOARD
========================================================= */

async function showDashboard() {

    hideAllSections();

    dashboardSection.classList.remove("hidden");

    await loadQuizzes();

    await loadResults();

    if (currentUser &&
        currentUser.role === "admin") {

        adminSection.classList.remove("hidden");

        await loadAdminResults();
    }
}


/* =========================================================
   HIDE ALL SECTIONS
========================================================= */

function hideAllSections() {

    loginSection.classList.add("hidden");

    registerSection.classList.add("hidden");

    dashboardSection.classList.add("hidden");

    quizSection.classList.add("hidden");

    resultSection.classList.add("hidden");

    adminSection.classList.add("hidden");
}


/* =========================================================
   LOAD QUIZZES
========================================================= */

async function loadQuizzes() {

    const container =
        document.getElementById("quizList");

    container.innerHTML =
        "<p>Loading quizzes...</p>";

    try {

        const response =
            await fetch("/api/quizzes");

        const quizzes =
            await response.json();

        if (!response.ok) {
            container.innerHTML =
                `<p class="error">${quizzes.error}</p>`;

            return;
        }

        if (quizzes.length === 0) {

            container.innerHTML =
                "<p>No quizzes available.</p>";

            return;
        }

        container.innerHTML = "";

        quizzes.forEach((quiz) => {

            const div =
                document.createElement("div");

            div.className = "quiz-card";

            div.innerHTML = `
                <h3>${escapeHtml(quiz.title)}</h3>

                <p>
                    ${escapeHtml(
                        quiz.description || "No description"
                    )}
                </p>

                <p>
                    Duration:
                    ${quiz.duration_minutes} minutes
                </p>

                <p>
                    Questions:
                    ${quiz.question_count}
                </p>

                <button
                    onclick="startQuiz(${quiz.id})"
                >
                    Start Quiz
                </button>
            `;

            container.appendChild(div);
        });

    } catch (error) {

        container.innerHTML =
            "<p class='error'>Could not load quizzes.</p>";
    }
}


/* =========================================================
   START QUIZ
========================================================= */

async function startQuiz(quizId) {

    try {

        const response =
            await fetch(
                `/api/quizzes/${quizId}/start`,
                {
                    method: "POST"
                }
            );

        const data =
            await response.json();

        if (!response.ok) {

            alert(data.error);

            return;
        }

        currentQuiz = data;

        hideAllSections();

        quizSection.classList.remove("hidden");

        document.getElementById("quizTitle")
            .textContent =
            data.quiz.title;

        renderQuestions(data.questions);

        startTimer(data.quiz.endTime);

    } catch (error) {

        alert("Could not start quiz.");
    }
}


/* =========================================================
   RENDER QUESTIONS
========================================================= */

function renderQuestions(questions) {

    const container =
        document.getElementById(
            "questionsContainer"
        );

    container.innerHTML = "";

    questions.forEach((question, index) => {

        const div =
            document.createElement("div");

        div.className = "question";

        div.innerHTML = `
            <h3>
                ${index + 1}.
                ${escapeHtml(
                    question.question_text
                )}
            </h3>

            <label class="option">
                <input
                    type="radio"
                    name="question_${question.id}"
                    value="A"
                >
                ${escapeHtml(question.option_a)}
            </label>

            <label class="option">
                <input
                    type="radio"
                    name="question_${question.id}"
                    value="B"
                >
                ${escapeHtml(question.option_b)}
            </label>

            <label class="option">
                <input
                    type="radio"
                    name="question_${question.id}"
                    value="C"
                >
                ${escapeHtml(question.option_c)}
            </label>

            <label class="option">
                <input
                    type="radio"
                    name="question_${question.id}"
                    value="D"
                >
                ${escapeHtml(question.option_d)}
            </label>
        `;

        container.appendChild(div);
    });
}


/* =========================================================
   SERVER-CONTROLLED TIMER
========================================================= */

function startTimer(endTime) {

    clearInterval(timerInterval);

    const timer =
        document.getElementById("timer");

    function updateTimer() {

        const remaining =
            Math.max(
                0,
                endTime - Date.now()
            );

        const totalSeconds =
            Math.floor(
                remaining / 1000
            );

        const minutes =
            Math.floor(
                totalSeconds / 60
            );

        const seconds =
            totalSeconds % 60;

        timer.textContent =
            `Time: ${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;

        if (remaining <= 0) {

            clearInterval(timerInterval);

            alert(
                "Time is over. The quiz will be submitted."
            );

            submitQuiz(true);
        }
    }

    updateTimer();

    timerInterval =
        setInterval(
            updateTimer,
            1000
        );
}


/* =========================================================
   SUBMIT QUIZ
========================================================= */

document
    .getElementById("quizForm")
    .addEventListener("submit", (event) => {

        event.preventDefault();

        submitQuiz(false);
    });


async function submitQuiz(autoSubmit) {

    if (!currentQuiz) {
        return;
    }

    clearInterval(timerInterval);

    const answers = {};

    currentQuiz.questions.forEach(
        (question) => {

            const selected =
                document.querySelector(
                    `input[name="question_${question.id}"]:checked`
                );

            if (selected) {
                answers[question.id] =
                    selected.value;
            }
        }
    );

    try {

        const response =
            await fetch(
                `/api/quizzes/${currentQuiz.quiz.id}/submit`,
                {
                    method: "POST",

                    headers: {
                        "Content-Type":
                            "application/json"
                    },

                    body: JSON.stringify({
                        answers
                    })
                }
            );

        const data =
            await response.json();

        if (!response.ok) {

            alert(data.error);

            return;
        }

        showResult(data);

        currentQuiz = null;

    } catch (error) {

        alert(
            "Could not submit quiz."
        );
    }
}


/* =========================================================
   SHOW RESULT
========================================================= */

function showResult(data) {

    hideAllSections();

    resultSection.classList.remove("hidden");

    const container =
        document.getElementById(
            "resultContent"
        );

    container.innerHTML = `
        <div class="result-box">

            <h3>
                ${data.percentage}%
            </h3>

            <p>
                Score:
                ${data.score}
                /
                ${data.totalQuestions}
            </p>

            <p>
                ${getResultMessage(data.percentage)}
            </p>

        </div>
    `;
}


/* =========================================================
   RESULT MESSAGE
========================================================= */

function getResultMessage(percentage) {

    if (percentage >= 80) {
        return "Excellent performance!";
    }

    if (percentage >= 60) {
        return "Good job!";
    }

    if (percentage >= 40) {
        return "Keep practicing!";
    }

    return "You can improve with more practice.";
}


/* =========================================================
   LOAD USER RESULTS
========================================================= */

async function loadResults() {

    const container =
        document.getElementById(
            "resultList"
        );

    try {

        const response =
            await fetch("/api/results");

        const results =
            await response.json();

        if (!response.ok) {

            container.innerHTML =
                `<p class="error">${results.error}</p>`;

            return;
        }

        if (results.length === 0) {

            container.innerHTML =
                "<p>No quiz results yet.</p>";

            return;
        }

        let html = `
            <table>

                <tr>
                    <th>Quiz</th>
                    <th>Score</th>
                    <th>Percentage</th>
                    <th>Date</th>
                </tr>
        `;

        results.forEach((result) => {

            html += `
                <tr>

                    <td>
                        ${escapeHtml(
                            result.quiz_title
                        )}
                    </td>

                    <td>
                        ${result.score}
                        /
                        ${result.total_questions}
                    </td>

                    <td>
                        ${result.percentage}%
                    </td>

                    <td>
                        ${new Date(
                            result.completed_at
                        ).toLocaleString()}
                    </td>

                </tr>
            `;
        });

        html += "</table>";

        container.innerHTML = html;

    } catch (error) {

        container.innerHTML =
            "<p class='error'>Could not load results.</p>";
    }
}


/* =========================================================
   ADMIN - CREATE QUIZ
========================================================= */

document
    .getElementById("createQuizForm")
    .addEventListener(
        "submit",
        async (event) => {

            event.preventDefault();

            const title =
                document.getElementById(
                    "quizTitleInput"
                ).value;

            const description =
                document.getElementById(
                    "quizDescriptionInput"
                ).value;

            const duration_minutes =
                document.getElementById(
                    "quizDurationInput"
                ).value;

            const message =
                document.getElementById(
                    "adminQuizMessage"
                );

            try {

                const response =
                    await fetch(
                        "/api/admin/quizzes",
                        {
                            method: "POST",

                            headers: {
                                "Content-Type":
                                    "application/json"
                            },

                            body: JSON.stringify({
                                title,
                                description,
                                duration_minutes
                            })
                        }
                    );

                const data =
                    await response.json();

                if (!response.ok) {

                    message.textContent =
                        data.error;

                    message.className =
                        "error";

                    return;
                }

                message.textContent =
                    `Quiz created successfully. Quiz ID: ${data.quizId}`;

                message.className =
                    "success";

                document
                    .getElementById(
                        "createQuizForm"
                    )
                    .reset();

                await loadQuizzes();

            } catch (error) {

                message.textContent =
                    "Could not create quiz.";

                message.className =
                    "error";
            }
        }
    );


/* =========================================================
   ADMIN - ADD QUESTION
========================================================= */

document
    .getElementById("addQuestionForm")
    .addEventListener(
        "submit",
        async (event) => {

            event.preventDefault();

            const quiz_id =
                document.getElementById(
                    "questionQuizId"
                ).value;

            const question_text =
                document.getElementById(
                    "questionText"
                ).value;

            const option_a =
                document.getElementById(
                    "optionA"
                ).value;

            const option_b =
                document.getElementById(
                    "optionB"
                ).value;

            const option_c =
                document.getElementById(
                    "optionC"
                ).value;

            const option_d =
                document.getElementById(
                    "optionD"
                ).value;

            const correct_option =
                document.getElementById(
                    "correctOption"
                ).value;

            const message =
                document.getElementById(
                    "adminQuestionMessage"
                );

            try {

                const response =
                    await fetch(
                        "/api/admin/questions",
                        {
                            method: "POST",

                            headers: {
                                "Content-Type":
                                    "application/json"
                            },

                            body: JSON.stringify({
                                quiz_id,
                                question_text,
                                option_a,
                                option_b,
                                option_c,
                                option_d,
                                correct_option
                            })
                        }
                    );

                const data =
                    await response.json();

                if (!response.ok) {

                    message.textContent =
                        data.error;

                    message.className =
                        "error";

                    return;
                }

                message.textContent =
                    "Question added successfully.";

                message.className =
                    "success";

                document
                    .getElementById(
                        "addQuestionForm"
                    )
                    .reset();

            } catch (error) {

                message.textContent =
                    "Could not add question.";

                message.className =
                    "error";
            }
        }
    );


/* =========================================================
   ADMIN - LOAD RESULTS
========================================================= */

async function loadAdminResults() {

    const container =
        document.getElementById(
            "adminResults"
        );

    if (!container) {
        return;
    }

    try {

        const response =
            await fetch(
                "/api/admin/results"
            );

        const results =
            await response.json();

        if (!response.ok) {

            container.innerHTML =
                `<p class="error">${results.error}</p>`;

            return;
        }

        if (results.length === 0) {

            container.innerHTML =
                "<p>No results available.</p>";

            return;
        }

        let html = `
            <table>

                <tr>
                    <th>Student</th>
                    <th>Email</th>
                    <th>Quiz</th>
                    <th>Score</th>
                    <th>Percentage</th>
                </tr>
        `;

        results.forEach((result) => {

            html += `
                <tr>

                    <td>
                        ${escapeHtml(
                            result.student_name
                        )}
                    </td>

                    <td>
                        ${escapeHtml(
                            result.email
                        )}
                    </td>

                    <td>
                        ${escapeHtml(
                            result.quiz_title
                        )}
                    </td>

                    <td>
                        ${result.score}
                        /
                        ${result.total_questions}
                    </td>

                    <td>
                        ${result.percentage}%
                    </td>

                </tr>
            `;
        });

        html += "</table>";

        container.innerHTML = html;

    } catch (error) {

        container.innerHTML =
            "<p class='error'>Could not load admin results.</p>";
    }
}


/* =========================================================
   LOGOUT
========================================================= */

async function logout() {

    try {

        await fetch(
            "/api/logout",
            {
                method: "POST"
            }
        );

        currentUser = null;

        currentQuiz = null;

        clearInterval(timerInterval);

        showLogin();

    } catch (error) {

        alert("Logout failed.");
    }
}


/* =========================================================
   HTML SECURITY
========================================================= */

function escapeHtml(value) {

    if (value === null ||
        value === undefined) {

        return "";
    }

    return String(value)
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#039;");
}
