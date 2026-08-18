const express = require("express");
const mysql = require("mysql2/promise");
const bcrypt = require("bcrypt");
const session = require("express-session");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
require("dotenv").config();

const app = express();
const PORT = process.env.PORT || 3000;

app.use(helmet());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use(
    rateLimit({
        windowMs: 15 * 60 * 1000,
        max: 200,
        message: {
            error: "Too many requests. Please try again later."
        }
    })
);

app.use(
    session({
        secret: process.env.SESSION_SECRET || "quiz-secret-change-this",
        resave: false,
        saveUninitialized: false,
        cookie: {
            httpOnly: true,
            maxAge: 60 * 60 * 1000
        }
    })
);

app.use(express.static("public"));

/* =========================================================
   DATABASE CONNECTION
========================================================= */

const pool = mysql.createPool({
    host: process.env.DB_HOST || "localhost",
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    database: process.env.DB_NAME || "online_quiz",
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
});

/* =========================================================
   DATABASE INITIALIZATION
========================================================= */

async function initializeDatabase() {
    try {
        await pool.query(`
            CREATE TABLE IF NOT EXISTS users (
                id INT AUTO_INCREMENT PRIMARY KEY,
                name VARCHAR(100) NOT NULL,
                email VARCHAR(150) NOT NULL UNIQUE,
                password VARCHAR(255) NOT NULL,
                role ENUM('student', 'admin') DEFAULT 'student',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS quizzes (
                id INT AUTO_INCREMENT PRIMARY KEY,
                title VARCHAR(200) NOT NULL,
                description TEXT,
                duration_minutes INT NOT NULL DEFAULT 10,
                total_questions INT NOT NULL DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS questions (
                id INT AUTO_INCREMENT PRIMARY KEY,
                quiz_id INT NOT NULL,
                question_text TEXT NOT NULL,
                option_a VARCHAR(500) NOT NULL,
                option_b VARCHAR(500) NOT NULL,
                option_c VARCHAR(500) NOT NULL,
                option_d VARCHAR(500) NOT NULL,
                correct_option ENUM('A','B','C','D') NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

                CONSTRAINT fk_question_quiz
                FOREIGN KEY (quiz_id)
                REFERENCES quizzes(id)
                ON DELETE CASCADE
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS results (
                id INT AUTO_INCREMENT PRIMARY KEY,
                user_id INT NOT NULL,
                quiz_id INT NOT NULL,
                score INT NOT NULL,
                total_questions INT NOT NULL,
                percentage DECIMAL(5,2) NOT NULL,
                started_at DATETIME NOT NULL,
                completed_at DATETIME NOT NULL,

                CONSTRAINT fk_result_user
                FOREIGN KEY (user_id)
                REFERENCES users(id)
                ON DELETE CASCADE,

                CONSTRAINT fk_result_quiz
                FOREIGN KEY (quiz_id)
                REFERENCES quizzes(id)
                ON DELETE CASCADE
            )
        `);

        console.log("Database tables are ready.");
    } catch (error) {
        console.error("Database initialization error:", error.message);
    }
}

/* =========================================================
   MIDDLEWARE
========================================================= */

function requireLogin(req, res, next) {
    if (!req.session.user) {
        return res.status(401).json({
            error: "Please login first."
        });
    }

    next();
}

function requireAdmin(req, res, next) {
    if (!req.session.user || req.session.user.role !== "admin") {
        return res.status(403).json({
            error: "Admin access required."
        });
    }

    next();
}

/* =========================================================
   REGISTER
========================================================= */

app.post("/api/register", async (req, res) => {
    try {
        const { name, email, password } = req.body;

        if (!name || !email || !password) {
            return res.status(400).json({
                error: "Name, email and password are required."
            });
        }

        if (password.length < 6) {
            return res.status(400).json({
                error: "Password must contain at least 6 characters."
            });
        }

        const normalizedEmail = email.trim().toLowerCase();

        const [existing] = await pool.query(
            "SELECT id FROM users WHERE email = ?",
            [normalizedEmail]
        );

        if (existing.length > 0) {
            return res.status(409).json({
                error: "Email is already registered."
            });
        }

        const hashedPassword = await bcrypt.hash(password, 10);

        await pool.query(
            `INSERT INTO users (name, email, password)
             VALUES (?, ?, ?)`,
            [name.trim(), normalizedEmail, hashedPassword]
        );

        res.status(201).json({
            message: "Registration successful."
        });
    } catch (error) {
        console.error(error);

        res.status(500).json({
            error: "Registration failed."
        });
    }
});

/* =========================================================
   LOGIN
========================================================= */

app.post("/api/login", async (req, res) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({
                error: "Email and password are required."
            });
        }

        const [users] = await pool.query(
            `SELECT id, name, email, password, role
             FROM users
             WHERE email = ?`,
            [email.trim().toLowerCase()]
        );

        if (users.length === 0) {
            return res.status(401).json({
                error: "Invalid email or password."
            });
        }

        const user = users[0];

        const validPassword = await bcrypt.compare(
            password,
            user.password
        );

        if (!validPassword) {
            return res.status(401).json({
                error: "Invalid email or password."
            });
        }

        req.session.user = {
            id: user.id,
            name: user.name,
            email: user.email,
            role: user.role
        };

        res.json({
            message: "Login successful.",
            user: req.session.user
        });
    } catch (error) {
        console.error(error);

        res.status(500).json({
            error: "Login failed."
        });
    }
});

/* =========================================================
   LOGOUT
========================================================= */

app.post("/api/logout", (req, res) => {
    req.session.destroy(() => {
        res.json({
            message: "Logged out successfully."
        });
    });
});

/* =========================================================
   CURRENT USER
========================================================= */

app.get("/api/me", (req, res) => {
    res.json({
        user: req.session.user || null
    });
});

/* =========================================================
   GET QUIZZES
========================================================= */

app.get("/api/quizzes", requireLogin, async (req, res) => {
    try {
        const [quizzes] = await pool.query(`
            SELECT
                q.id,
                q.title,
                q.description,
                q.duration_minutes,
                COUNT(questions.id) AS question_count
            FROM quizzes q
            LEFT JOIN questions
                ON q.id = questions.quiz_id
            GROUP BY
                q.id,
                q.title,
                q.description,
                q.duration_minutes
            ORDER BY q.id DESC
        `);

        res.json(quizzes);
    } catch (error) {
        console.error(error);

        res.status(500).json({
            error: "Could not load quizzes."
        });
    }
});

/* =========================================================
   START QUIZ
========================================================= */

app.post("/api/quizzes/:id/start", requireLogin, async (req, res) => {
    try {
        const quizId = Number(req.params.id);

        if (!Number.isInteger(quizId)) {
            return res.status(400).json({
                error: "Invalid quiz ID."
            });
        }

        const [quizzes] = await pool.query(
            `SELECT id, title, duration_minutes
             FROM quizzes
             WHERE id = ?`,
            [quizId]
        );

        if (quizzes.length === 0) {
            return res.status(404).json({
                error: "Quiz not found."
            });
        }

        const quiz = quizzes[0];

        const [questions] = await pool.query(
            `SELECT
                id,
                question_text,
                option_a,
                option_b,
                option_c,
                option_d
             FROM questions
             WHERE quiz_id = ?
             ORDER BY id`,
            [quizId]
        );

        if (questions.length === 0) {
            return res.status(400).json({
                error: "This quiz has no questions."
            });
        }

        const startedAt = new Date();
        const endTime =
            startedAt.getTime() +
            quiz.duration_minutes * 60 * 1000;

        req.session.activeQuiz = {
            quizId,
            startedAt: startedAt.toISOString(),
            endTime
        };

        res.json({
            quiz: {
                id: quiz.id,
                title: quiz.title,
                durationMinutes: quiz.duration_minutes,
                endTime
            },
            questions
        });
    } catch (error) {
        console.error(error);

        res.status(500).json({
            error: "Could not start quiz."
        });
    }
});

/* =========================================================
   SUBMIT QUIZ
========================================================= */

app.post("/api/quizzes/:id/submit", requireLogin, async (req, res) => {
    const connection = await pool.getConnection();

    try {
        const quizId = Number(req.params.id);
        const answers = req.body.answers;

        if (!Number.isInteger(quizId)) {
            return res.status(400).json({
                error: "Invalid quiz ID."
            });
        }

        if (!answers || typeof answers !== "object") {
            return res.status(400).json({
                error: "Answers are required."
            });
        }

        const activeQuiz = req.session.activeQuiz;

        if (!activeQuiz || activeQuiz.quizId !== quizId) {
            return res.status(400).json({
                error: "No active quiz session found."
            });
        }

        const now = Date.now();

        if (now > activeQuiz.endTime) {
            return res.status(400).json({
                error: "Time is over. Quiz cannot be submitted."
            });
        }

        const [questions] = await pool.query(
            `SELECT id, correct_option
             FROM questions
             WHERE quiz_id = ?`,
            [quizId]
        );

        let score = 0;

        for (const question of questions) {
            const submittedAnswer = answers[question.id];

            if (
                submittedAnswer &&
                submittedAnswer.toUpperCase() ===
                    question.correct_option
            ) {
                score++;
            }
        }

        const totalQuestions = questions.length;

        const percentage =
            totalQuestions === 0
                ? 0
                : Number(
                      ((score / totalQuestions) * 100).toFixed(2)
                  );

        const startedAt = new Date(activeQuiz.startedAt);
        const completedAt = new Date();

        await connection.beginTransaction();

        await connection.query(
            `INSERT INTO results
            (
                user_id,
                quiz_id,
                score,
                total_questions,
                percentage,
                started_at,
                completed_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [
                req.session.user.id,
                quizId,
                score,
                totalQuestions,
                percentage,
                startedAt,
                completedAt
            ]
        );

        await connection.commit();

        req.session.activeQuiz = null;

        res.json({
            message: "Quiz submitted successfully.",
            score,
            totalQuestions,
            percentage
        });
    } catch (error) {
        await connection.rollback();

        console.error(error);

        res.status(500).json({
            error: "Could not submit quiz."
        });
    } finally {
        connection.release();
    }
});

/* =========================================================
   USER RESULTS
========================================================= */

app.get("/api/results", requireLogin, async (req, res) => {
    try {
        const [results] = await pool.query(
            `SELECT
                r.id,
                q.title AS quiz_title,
                r.score,
                r.total_questions,
                r.percentage,
                r.started_at,
                r.completed_at
             FROM results r
             INNER JOIN quizzes q
                ON r.quiz_id = q.id
             WHERE r.user_id = ?
             ORDER BY r.completed_at DESC`,
            [req.session.user.id]
        );

        res.json(results);
    } catch (error) {
        console.error(error);

        res.status(500).json({
            error: "Could not load results."
        });
    }
});

/* =========================================================
   ADMIN - CREATE QUIZ
========================================================= */

app.post("/api/admin/quizzes", requireAdmin, async (req, res) => {
    try {
        const {
            title,
            description,
            duration_minutes
        } = req.body;

        if (!title || !duration_minutes) {
            return res.status(400).json({
                error: "Title and duration are required."
            });
        }

        const duration = Number(duration_minutes);

        if (!Number.isInteger(duration) || duration <= 0) {
            return res.status(400).json({
                error: "Duration must be a positive number."
            });
        }

        const [result] = await pool.query(
            `INSERT INTO quizzes
            (title, description, duration_minutes)
            VALUES (?, ?, ?)`,
            [
                title.trim(),
                description || "",
                duration
            ]
        );

        res.status(201).json({
            message: "Quiz created successfully.",
            quizId: result.insertId
        });
    } catch (error) {
        console.error(error);

        res.status(500).json({
            error: "Could not create quiz."
        });
    }
});

/* =========================================================
   ADMIN - ADD QUESTION
========================================================= */

app.post(
    "/api/admin/questions",
    requireAdmin,
    async (req, res) => {
        try {
            const {
                quiz_id,
                question_text,
                option_a,
                option_b,
                option_c,
                option_d,
                correct_option
            } = req.body;

            if (
                !quiz_id ||
                !question_text ||
                !option_a ||
                !option_b ||
                !option_c ||
                !option_d ||
                !correct_option
            ) {
                return res.status(400).json({
                    error: "All question fields are required."
                });
            }

            const correct = correct_option.toUpperCase();

            if (!["A", "B", "C", "D"].includes(correct)) {
                return res.status(400).json({
                    error: "Correct option must be A, B, C or D."
                });
            }

            const [quiz] = await pool.query(
                "SELECT id FROM quizzes WHERE id = ?",
                [quiz_id]
            );

            if (quiz.length === 0) {
                return res.status(404).json({
                    error: "Quiz not found."
                });
            }

            await pool.query(
                `INSERT INTO questions
                (
                    quiz_id,
                    question_text,
                    option_a,
                    option_b,
                    option_c,
                    option_d,
                    correct_option
                )
                VALUES (?, ?, ?, ?, ?, ?, ?)`,
                [
                    quiz_id,
                    question_text.trim(),
                    option_a.trim(),
                    option_b.trim(),
                    option_c.trim(),
                    option_d.trim(),
                    correct
                ]
            );

            await pool.query(
                `UPDATE quizzes
                 SET total_questions = (
                    SELECT COUNT(*)
                    FROM questions
                    WHERE questions.quiz_id = quizzes.id
                 )
                 WHERE id = ?`,
                [quiz_id]
            );

            res.status(201).json({
                message: "Question added successfully."
            });
        } catch (error) {
            console.error(error);

            res.status(500).json({
                error: "Could not add question."
            });
        }
    }
);

/* =========================================================
   ADMIN - VIEW ALL RESULTS
========================================================= */

app.get(
    "/api/admin/results",
    requireAdmin,
    async (req, res) => {
        try {
            const [results] = await pool.query(`
                SELECT
                    r.id,
                    u.name AS student_name,
                    u.email,
                    q.title AS quiz_title,
                    r.score,
                    r.total_questions,
                    r.percentage,
                    r.completed_at
                FROM results r
                INNER JOIN users u
                    ON r.user_id = u.id
                INNER JOIN quizzes q
                    ON r.quiz_id = q.id
                ORDER BY r.completed_at DESC
            `);

            res.json(results);
        } catch (error) {
            console.error(error);

            res.status(500).json({
                error: "Could not load admin results."
            });
        }
    }
);

/* =========================================================
   CREATE DEFAULT ADMIN
========================================================= */

async function createDefaultAdmin() {
    try {
        const adminEmail = "admin@quiz.com";
        const adminPassword = "admin123";

        const [users] = await pool.query(
            "SELECT id FROM users WHERE email = ?",
            [adminEmail]
        );

        if (users.length === 0) {
            const hashedPassword = await bcrypt.hash(
                adminPassword,
                10
            );

            await pool.query(
                `INSERT INTO users
                (name, email, password, role)
                VALUES (?, ?, ?, 'admin')`,
                [
                    "Quiz Administrator",
                    adminEmail,
                    hashedPassword
                ]
            );

            console.log("Default admin created.");
            console.log("Email: admin@quiz.com");
            console.log("Password: admin123");
        }
    } catch (error) {
        console.error(
            "Admin creation error:",
            error.message
        );
    }
}

/* =========================================================
   SERVER
========================================================= */

async function startServer() {
    await initializeDatabase();
    await createDefaultAdmin();

    app.listen(PORT, () => {
        console.log(
            `Online Quiz System running at http://localhost:${PORT}`
        );
    });
}

startServer();
