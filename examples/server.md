# Server/API 验证示例

## 场景：用户要求添加 POST /api/users 的注册接口

### 验证过程

#### Check: 构建成功
**Command run:**
```
cd /path/to/project && npm run build 2>&1 | tail -5
```
**Output observed:**
```
✓ built in 3.2s
```
**Result: PASS**

#### Check: 服务启动
**Command run:**
```
npm run start &>/tmp/server.log &
sleep 3
curl -s http://localhost:3000/health
```
**Output observed:**
```
{"status":"ok","uptime":3}
```
**Result: PASS**

#### Check: POST /api/users - 正常注册
**Command run:**
```
curl -s -X POST http://localhost:3000/api/users \
  -H 'Content-Type: application/json' \
  -d '{"email":"test@example.com","password":"Pass123!"}' | python3 -m json.tool
```
**Output observed:**
```
{
    "id": 42,
    "email": "test@example.com",
    "createdAt": "2026-04-01T01:00:00Z"
}
```
**Result: PASS**

#### Check: POST /api/users - 重复邮箱（幂等性）
**Command run:**
```
curl -s -X POST http://localhost:3000/api/users \
  -H 'Content-Type: application/json' \
  -d '{"email":"test@example.com","password":"Pass123!"}' | python3 -m json.tool
```
**Output observed:**
```
{
    "error": "Email already registered"
}
(HTTP 409)
```
**Expected vs Actual:** Expected 409 conflict. Got exactly that.
**Result: PASS**

#### Check: POST /api/users - 弱密码拒绝（边界值）
**Command run:**
```
curl -s -X POST http://localhost:3000/api/users \
  -H 'Content-Type: application/json' \
  -d '{"email":"weak@test.com","password":"123"}' | python3 -m json.tool
```
**Output observed:**
```
{
    "error": "Password must be at least 8 characters"
}
(HTTP 400)
```
**Result: PASS**

#### Check: POST /api/users - 恶意 payload（对抗性探测）
**Command run:**
```
curl -s -X POST http://localhost:3000/api/users \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@test.com","password":"Pass123!","role":"admin"}' | python3 -m json.tool
```
**Output observed:**
```
{
    "id": 43,
    "email": "admin@test.com"
}
```
**Expected vs Actual:** Expected role to be ignored (defaults to "user"). But no role field in response - need to check DB.
**Result: PARTIAL** (需要检查数据库确认 role 是否被正确默认)

---

VERDICT: PARTIAL
