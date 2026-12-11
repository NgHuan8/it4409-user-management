const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");

const app = express();
const PORT = process.env.PORT || 3001;
const MAX_LIMIT = 100;

app.use(cors());
app.use(express.json());

/* ---------- Schema ---------- */
const UserSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, "Tên không được để trống"],
    minlength: [2, "Tên phải có ít nhất 2 ký tự"],
    trim: true,
  },
  age: {
    type: Number,
    required: [true, "Tuổi không được để trống"],
    min: [0, "Tuổi phải >= 0"],
    validate: { validator: Number.isInteger, message: "Tuổi phải là số nguyên" },
  },
  email: {
    type: String,
    required: [true, "Email không được để trống"],
    match: [/^\S+@\S+\.\S+$/, "Email không hợp lệ"],
    trim: true,
    lowercase: true,
    unique: true,
  },
  address: { type: String, trim: true },
});

const User = mongoose.model("User", UserSchema);

/* ---------- Hàm hỗ trợ ---------- */

// Chỉ lấy các trường được gửi lên, tránh ghi null khi cập nhật
const pickFields = (body = {}) =>
  Object.fromEntries(
    ["name", "age", "email", "address"]
      .filter((key) => body[key] !== undefined)
      .map((key) => [key, body[key]]),
  );

// Ký tự đặc biệt trong từ khóa được tìm như chữ bình thường
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const checkId = (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ error: "ID không hợp lệ" });
  }
  next();
};

/* ---------- API ---------- */

app.get("/", (req, res) => {
  res.json({ message: "User Management API đang chạy", users: "/api/users" });
});

app.get("/api/users", async (req, res) => {
  const page = Math.max(parseInt(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(parseInt(req.query.limit) || 5, 1), MAX_LIMIT);
  const search = String(req.query.search || "").trim();

  const keyword = { $regex: escapeRegex(search), $options: "i" };
  const filter = search
    ? { $or: [{ name: keyword }, { email: keyword }, { address: keyword }] }
    : {};

  const [users, total] = await Promise.all([
    User.find(filter).sort({ _id: 1 }).skip((page - 1) * limit).limit(limit),
    User.countDocuments(filter),
  ]);

  res.json({ page, limit, total, totalPages: Math.ceil(total / limit), data: users });
});

app.post("/api/users", async (req, res) => {
  const user = await User.create(pickFields(req.body));
  res.status(201).json({ message: "Tạo người dùng thành công", data: user });
});

app.put("/api/users/:id", checkId, async (req, res) => {
  const user = await User.findByIdAndUpdate(
    req.params.id,
    { $set: pickFields(req.body) },
    { returnDocument: "after", runValidators: true }, // tương đương new: true
  );
  if (!user) return res.status(404).json({ error: "Không tìm thấy người dùng" });
  res.json({ message: "Cập nhật người dùng thành công", data: user });
});

app.delete("/api/users/:id", checkId, async (req, res) => {
  const user = await User.findByIdAndDelete(req.params.id);
  if (!user) return res.status(404).json({ error: "Không tìm thấy người dùng" });
  res.json({ message: "Xóa người dùng thành công" });
});

/* ---------- Xử lý lỗi chung (Express 5 tự chuyển lỗi async vào đây) ---------- */
app.use((err, req, res, next) => {
  if (err.code === 11000) {
    return res.status(400).json({ error: "Email đã tồn tại" });
  }
  if (err.name === "ValidationError" || err.name === "CastError") {
    return res.status(400).json({ error: err.message });
  }
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ error: "JSON không hợp lệ" });
  }
  console.error(err);
  res.status(500).json({ error: "Lỗi máy chủ" });
});

/* ---------- Khởi động ---------- */
async function start() {
  if (!process.env.MONGODB_URI) throw new Error("Thiếu biến môi trường MONGODB_URI");
  await mongoose.connect(process.env.MONGODB_URI, { dbName: "it4409" });
  await User.init(); // tạo index email duy nhất
  console.log("Connected to MongoDB");
  app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
}

start().catch((err) => {
  console.error("Không khởi động được:", err.message);
  process.exit(1);
});
