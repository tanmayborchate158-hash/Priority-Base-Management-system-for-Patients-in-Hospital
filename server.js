const express = require('express');
const cors = require('cors');
const { Server } = require('socket.io');
const http = require('http');
const path = require('path');
const fs = require('fs');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  }
});

const DATA_DIR = path.join(__dirname, 'data');
const PATIENTS_FILE = path.join(DATA_DIR, 'patients.json');

function ensureDataFile() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(PATIENTS_FILE)) {
    fs.writeFileSync(PATIENTS_FILE, '[]', 'utf8');
  }
}

function readPatientsFromDisk() {
  ensureDataFile();
  try {
    const raw = fs.readFileSync(PATIENTS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    console.error('Failed to read patients file:', error.message);
    return [];
  }
}

function writePatientsToDisk(nextPatients) {
  ensureDataFile();
  fs.writeFileSync(PATIENTS_FILE, JSON.stringify(nextPatients, null, 2), 'utf8');
}

let patientsStore = readPatientsFromDisk();

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname)));

// Serve the main HTML file
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.get('/api/patients', (req, res) => {
  res.json({ patients: patientsStore });
});

app.post('/api/patients', (req, res) => {
  const patient = req.body;
  if (!patient || !patient.id || !patient.name || !patient.severity) {
    return res.status(400).json({ error: 'Invalid patient payload' });
  }

  const exists = patientsStore.some((p) => p.id === patient.id);
  if (exists) {
    return res.status(409).json({ error: 'Patient with this ID already exists' });
  }

  patientsStore.push(patient);
  writePatientsToDisk(patientsStore);
  return res.status(201).json({ ok: true, patient });
});

app.get('/api/patients/:id/receipt', (req, res) => {
  const patient = patientsStore.find((p) => p.id === req.params.id);
  if (!patient) {
    return res.status(404).send('Patient not found');
  }

  const lines = [
    'Hospital Intake Receipt',
    '======================',
    `Receipt Time: ${new Date().toISOString()}`,
    `Patient ID: ${patient.id}`,
    `Name: ${patient.name}`,
    `Age: ${patient.age}`,
    `Severity: ${patient.severity}`,
    `Symptoms: ${patient.symptoms}`,
    `Heart Rate: ${patient.vitals?.heartRate ?? ''}`,
    `Systolic BP: ${patient.vitals?.systolic ?? ''}`,
    `SpO2: ${patient.vitals?.oxygen ?? ''}`,
    `Notes: ${patient.notes || ''}`,
    `Arrived At: ${new Date(patient.arrivedAt).toISOString()}`
  ];

  const receipt = `${lines.join('\n')}\n`;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="receipt-${patient.id}.txt"`);
  return res.send(receipt);
});

// Socket.IO connection handling for real-time features
io.on('connection', (socket) => {
  console.log('✅ User connected:', socket.id);

  socket.on('patient-added', (patient) => {
    console.log('📝 Patient added:', patient.name);
    const exists = patientsStore.some((p) => p.id === patient.id);
    if (!exists) {
      patientsStore.push(patient);
      writePatientsToDisk(patientsStore);
    }
    socket.broadcast.emit('patient-added', patient);
  });

  socket.on('patient-updated', (patient) => {
    console.log('🔄 Patient updated:', patient.name);
    const index = patientsStore.findIndex((p) => p.id === patient.id);
    if (index !== -1) {
      patientsStore[index] = patient;
      writePatientsToDisk(patientsStore);
    }
    socket.broadcast.emit('patient-updated', patient);
  });

  socket.on('patient-removed', (patientId) => {
    console.log('🗑️ Patient removed:', patientId);
    patientsStore = patientsStore.filter((p) => p.id !== patientId);
    writePatientsToDisk(patientsStore);
    socket.broadcast.emit('patient-removed', patientId);
  });

  socket.on('disconnect', () => {
    console.log('❌ User disconnected:', socket.id);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log('🏥 Priority Management System Server');
  console.log('=====================================');
  console.log(`🚀 Server running on port ${PORT}`);
  console.log(`🌐 Open http://localhost:${PORT} to view the application`);
  console.log('📡 Real-time features enabled');
  console.log('✅ Ready to accept connections');
});
