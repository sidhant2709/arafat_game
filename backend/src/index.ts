import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import fs from 'fs'
import path from 'path'
import Database from 'better-sqlite3'
import dotenv from 'dotenv'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import fetch from 'node-fetch'
import { generatePersonalizedAdvice } from './llm'

dotenv.config()
const app = express()
app.use(helmet())
app.use(cors())
app.use(express.json())

const dataDir = path.join(__dirname, '..', 'data')
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir)
const dbFile = path.join(dataDir, 'phra_enterprise.db')
const db = new Database(dbFile)
const schema = fs.readFileSync(path.join(__dirname, '..', 'schema.sql'), 'utf8')
db.exec(schema)

const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret'

function signToken(payload:any){ return jwt.sign(payload, JWT_SECRET, {expiresIn: '7d'}) }

// Signup & login
app.post('/api/auth/signup', (req,res)=>{
  const {name,email,password} = req.body
  if(!email||!password) return res.status(400).json({error:'email/password required'})
  const exists = db.prepare('SELECT id FROM users WHERE email=?').get(email)
  if(exists) return res.status(400).json({error:'email exists'})
  const hash = bcrypt.hashSync(password,8)
  const info = db.prepare('INSERT INTO users (name,email,password_hash) VALUES (?,?,?)').run(name||null,email,hash)
  const user = db.prepare('SELECT id,name,email FROM users WHERE id=?').get(info.lastInsertRowid)
  const token = signToken({userId:user.id,email:user.email})
  res.json({user,token})
})

app.post('/api/auth/login',(req,res)=>{
  const {email,password} = req.body
  const u = db.prepare('SELECT id,email,password_hash,name FROM users WHERE email=?').get(email)
  if(!u) return res.status(400).json({error:'invalid'})
  if(!bcrypt.compareSync(password,u.password_hash)) return res.status(400).json({error:'invalid'})
  const token = signToken({userId:u.id,email:u.email})
  res.json({user:{id:u.id,email:u.email,name:u.name},token})
})

// Auth middleware
function authGuard(req:any,res:any,next:any){
  const h=req.headers.authorization
  if(!h) return res.status(401).json({error:'no auth'})
  try{
    const payload:any = jwt.verify(h.split(' ')[1],JWT_SECRET)
    req.user=payload; next()
  }catch(e){ return res.status(401).json({error:'bad token'}) }
}

// Predict endpoint
app.post('/api/predictCriticalRisk', authGuard, async (req,res)=>{
  const features=req.body.features||{}
  let mlResp:any
  try{
    const r=await fetch((process.env.ML_URL||'http://localhost:8000')+'/predict',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(features)})
    mlResp=await r.json()
  }catch(e){
    const score=Math.round((features.age||40-25)*0.8+Math.max(0,(8-(features.sleep_hours||7))*2)+(features.smoker?20:0))||25
    mlResp={riskScore:score,diseaseBreakdown:{heart:score/100}}
  }
  const llmText=await generatePersonalizedAdvice(mlResp.riskScore,mlResp.diseaseBreakdown,features)
  db.prepare('INSERT INTO risk_scores (user_id,risk_score,disease_breakdown,llm_text) VALUES (?,?,?,?)').run(req.user.userId,mlResp.riskScore,JSON.stringify(mlResp.diseaseBreakdown),llmText)
  res.json({riskScore:mlResp.riskScore,diseaseBreakdown:mlResp.diseaseBreakdown,llmText})
})

// Consent endpoint
app.post('/api/user/consent', authGuard, (req,res)=>{
  const {consentGiven}=req.body
  db.prepare('UPDATE users SET consent_given=? WHERE id=?').run(consentGiven?1:0,req.user.userId)
  res.json({ok:true})
})

app.get('/api/health',(req,res)=>res.json({status:'ok',version:'openai-integration'}))

const PORT=process.env.PORT||5000
app.listen(PORT,()=>console.log('Backend running on',PORT))
