// UniSphere Seed Data — All fictional

export const USERS = [
  // Administrator
  { id: 'u1', name: 'Dr. Admin Mokoena', email: 'admin@unisphere.ac.za', password: 'Admin@123', role: 'admin', avatar: 'AM', faculty: 'Executive Management' },
  
  // Student Success Officer
  { id: 'u4', name: 'Officer Zanele Khumalo', email: 'success@unisphere.ac.za', password: 'Success@123', role: 'success_officer', avatar: 'ZK', faculty: 'Student Affairs' },

  // Faculty Lecturers & Department Heads (12 Lecturers covering all 12 degree programmes)
  {
    id: 'u2',
    name: 'Prof. Sarah Dlamini',
    email: 'lecturer@unisphere.ac.za',
    password: 'Lecture@123',
    role: 'lecturer',
    avatar: 'SD',
    faculty: 'Computing & ICT',
    title: 'Head of Computing & Senior Lecturer',
    office: 'Turing Hall, Room 304',
    phone: '+27 11 555 0101',
    modules: ['m1', 'm2', 'm3', 'm4', 'm5']
  },
  {
    id: 'u7',
    name: 'Dr. Marcus Vance',
    email: 'marcus.vance@unisphere.ac.za',
    password: 'Lecture@123',
    role: 'lecturer',
    avatar: 'MV',
    faculty: 'Engineering & Built Environment',
    title: 'Associate Professor of Software Systems',
    office: 'Lovelace Eng Block, Lab 2B',
    phone: '+27 11 555 0102',
    modules: ['m6', 'm7', 'm8']
  },
  {
    id: 'u8',
    name: 'Dr. Nomsa Buthelezi',
    email: 'nomsa.buthelezi@unisphere.ac.za',
    password: 'Lecture@123',
    role: 'lecturer',
    avatar: 'NB',
    faculty: 'Commerce & Management Sciences',
    title: 'Senior Lecturer in Enterprise Information Systems',
    office: 'Commerce Quad, Room 112',
    phone: '+27 11 555 0103',
    modules: ['m9', 'm10']
  },
  {
    id: 'u9',
    name: 'Prof. Kevin Naidoo',
    email: 'kevin.naidoo@unisphere.ac.za',
    password: 'Lecture@123',
    role: 'lecturer',
    avatar: 'KN',
    faculty: 'Computing & ICT',
    title: 'Professor of Artificial Intelligence & Statistics',
    office: 'Data Innovation Center, Suite 4',
    phone: '+27 11 555 0104',
    modules: ['m11', 'm12']
  },
  {
    id: 'u10',
    name: 'Dr. Tariq Al-Mansoor',
    email: 'tariq.mansoor@unisphere.ac.za',
    password: 'Lecture@123',
    role: 'lecturer',
    avatar: 'TM',
    faculty: 'Computing & ICT',
    title: 'Principal Lecturer in Cyber Defense & Cryptography',
    office: 'Cyber Range Security Lab 1',
    phone: '+27 11 555 0105',
    modules: ['m13', 'm14']
  },
  {
    id: 'u11',
    name: 'Prof. Pieter Van Der Merwe',
    email: 'pieter.vandermerwe@unisphere.ac.za',
    password: 'Lecture@123',
    role: 'lecturer',
    avatar: 'PV',
    faculty: 'Engineering & Built Environment',
    title: 'Chair of Mechatronics & Mechanical Design',
    office: 'Robotics Workshop B, Room 10',
    phone: '+27 11 555 0106',
    modules: ['m15', 'm16']
  },
  {
    id: 'u12',
    name: 'Dr. Elena Rostova',
    email: 'elena.rostova@unisphere.ac.za',
    password: 'Lecture@123',
    role: 'lecturer',
    avatar: 'ER',
    faculty: 'Engineering & Built Environment',
    title: 'Senior Lecturer in Power Systems & Microelectronics',
    office: 'High Voltage Lab, Room 201',
    phone: '+27 11 555 0107',
    modules: ['m17', 'm18']
  },
  {
    id: 'u13',
    name: 'Prof. Siphiwe Khumalo (CA)',
    email: 'siphiwe.khumalo@unisphere.ac.za',
    password: 'Lecture@123',
    role: 'lecturer',
    avatar: 'SK',
    faculty: 'Commerce & Management Sciences',
    title: 'Professor of Accounting & Taxation',
    office: 'Accountancy Wing, Office 22',
    phone: '+27 11 555 0108',
    modules: ['m19', 'm20']
  },
  {
    id: 'u14',
    name: 'Dr. Amanda Venter',
    email: 'amanda.venter@unisphere.ac.za',
    password: 'Lecture@123',
    role: 'lecturer',
    avatar: 'AV',
    faculty: 'Commerce & Management Sciences',
    title: 'Senior Lecturer in Strategic Management & Marketing',
    office: 'Management Building, Room 310',
    phone: '+27 11 555 0109',
    modules: ['m21', 'm22']
  },
  {
    id: 'u15',
    name: 'Dr. Thandiwe Mabaso',
    email: 'thandiwe.mabaso@unisphere.ac.za',
    password: 'Lecture@123',
    role: 'lecturer',
    avatar: 'TM',
    faculty: 'Health Sciences',
    title: 'Director of Clinical Nursing Sciences',
    office: 'Health Sciences Clinical Wing, Office 5',
    phone: '+27 11 555 0110',
    modules: ['m23', 'm24']
  },
  {
    id: 'u16',
    name: 'Prof. David Chen',
    email: 'david.chen@unisphere.ac.za',
    password: 'Lecture@123',
    role: 'lecturer',
    avatar: 'DC',
    faculty: 'Health Sciences',
    title: 'Head of Pharmacotherapy & Drug Development',
    office: 'Pharmacology Complex, Lab 4',
    phone: '+27 11 555 0111',
    modules: ['m25', 'm26']
  },
  {
    id: 'u17',
    name: 'Adv. Lindiwe Sisulu',
    email: 'lindiwe.sisulu@unisphere.ac.za',
    password: 'Lecture@123',
    role: 'lecturer',
    avatar: 'LS',
    faculty: 'Law & Humanities',
    title: 'Senior Counsel & Dean of Law Studies',
    office: 'Law Chambers, Suite 101',
    phone: '+27 11 555 0112',
    modules: ['m27', 'm28']
  },

  // Enrolled Students
  { id: 'u3', name: 'Thabo Nkosi', email: 'student@unisphere.ac.za', studentEmail: 'st1042@unisphere.com', password: 'Student@123', role: 'student', avatar: 'TN', studentId: 'ST-1042', programme: 'BSc Computer Science', year: 2, personalEmail: 'thabo.nkosi@gmail.com', phone: '+27 72 345 6789' },
  { id: 'u5', name: 'Thembi Sithole', email: 'thembi@unisphere.ac.za', studentEmail: 'st1087@unisphere.com', password: 'Student@123', role: 'student', avatar: 'TS', studentId: 'ST-1087', programme: 'BSc Computer Science', year: 2, personalEmail: 'thembi.sithole@gmail.com', phone: '+27 83 234 5678' },
  { id: 'u6', name: 'Ayanda Mthembu', email: 'ayanda@unisphere.ac.za', studentEmail: 'st1113@unisphere.com', password: 'Student@123', role: 'student', avatar: 'AM', studentId: 'ST-1113', programme: 'BEng Software Engineering', year: 1, personalEmail: 'ayanda.m@gmail.com', phone: '+27 71 890 1234' },
];

export const PROGRAMMES = [
  {
    id: 'p1',
    code: 'BSC-CS',
    name: 'BSc Computer Science',
    faculty: 'Computing & ICT',
    years: 3,
    credits: 360,
    nqf: 7,
    fee: 45000,
    description: 'Develop rigorous technical mastery in algorithm design, scalable cloud computing, data structures, and enterprise full-stack development.',
    fullDescription: 'The Bachelor of Science in Computer Science equips students with foundational and advanced computing theory coupled with intensive practical software engineering. Students learn algorithms, low-level architecture, operating systems, database management systems, and modern AI pipelines. The curriculum bridges rigorous mathematical problem solving with real-world enterprise software delivery.',
    careerOpportunities: ['Full-Stack Software Engineer', 'Cloud Systems Architect', 'Database Administrator', 'Algorithm Research Scientist', 'DevOps & Infrastructure Lead'],
    requirements: { aps: 34, math: '65% (Mathematics)', science: '60% (Physical Sciences)', english: '60% (English HL/FAL)' }
  },
  {
    id: 'p2',
    code: 'BENG-SE',
    name: 'BEng Software Engineering',
    faculty: 'Engineering & Built Environment',
    years: 4,
    credits: 480,
    nqf: 8,
    fee: 52000,
    description: 'Professional engineering curriculum on mission-critical distributed systems, embedded firmware, real-time architectures, and systems safety.',
    fullDescription: 'The Bachelor of Engineering in Software Engineering is an accredited professional program focused on architecting reliable, fault-tolerant, high-performance distributed systems. Students master systems validation, computer hardware interfacing, microservice patterns, and enterprise cybersecurity protocols under strict engineering standards.',
    careerOpportunities: ['Systems Software Engineer', 'Embedded Systems Developer', 'DevOps Solutions Architect', 'Cybersecurity Systems Engineer', 'Enterprise Technical Director'],
    requirements: { aps: 36, math: '75% (Mathematics)', science: '70% (Physical Sciences)', english: '65% (English HL/FAL)' }
  },
  {
    id: 'p3',
    code: 'BCOM-IS',
    name: 'BCom Information Systems & Analytics',
    faculty: 'Commerce & Management Sciences',
    years: 3,
    credits: 360,
    nqf: 7,
    fee: 42000,
    description: 'Bridge business strategy and modern enterprise technology with corporate digital transformation, ERP systems, and BI analytics.',
    fullDescription: 'The BCom in Information Systems bridges executive business operations and technical IT infrastructure. Students master business intelligence, data modeling, enterprise resource planning (ERP), corporate IT governance, agile project management, and digital customer product strategy.',
    careerOpportunities: ['Business Systems Analyst', 'IT Project Manager', 'Enterprise ERP Consultant', 'BI & Reporting Analyst', 'Digital Transformation Strategist'],
    requirements: { aps: 32, math: '60% (Maths) or 75% (Maths Lit)', science: 'Not required', english: '60% (English HL/FAL)' }
  },
  {
    id: 'p4',
    code: 'BSC-DS',
    name: 'BSc Data Science & Artificial Intelligence',
    faculty: 'Computing & ICT',
    years: 3,
    credits: 360,
    nqf: 7,
    fee: 48000,
    description: 'Master advanced statistical modeling, deep learning architectures, computer vision, natural language processing, and big data infrastructure.',
    fullDescription: 'The BSc Data Science & AI curriculum immerses students into modern probabilistic reasoning, linear algebra, neural networks, computer vision, transformers, and petabyte-scale data pipelines. Students build predictive models and end-to-end autonomous machine learning solutions.',
    careerOpportunities: ['Machine Learning Engineer', 'Data Scientist', 'AI Quantitative Researcher', 'Big Data Pipeline Engineer', 'Analytics Specialist'],
    requirements: { aps: 35, math: '70% (Mathematics)', science: '65% (Physical Sciences)', english: '60% (English HL/FAL)' }
  },
  {
    id: 'p5',
    code: 'BSC-CYBER',
    name: 'BSc Cybersecurity & Digital Forensics',
    faculty: 'Computing & ICT',
    years: 3,
    credits: 360,
    nqf: 7,
    fee: 46500,
    description: 'Specialized training in penetration testing, threat hunting, applied cryptography, network defense, and forensic crime investigations.',
    fullDescription: 'This degree provides comprehensive knowledge in red-team penetration testing, blue-team SOC defense, malware reverse engineering, packet inspection, cloud workload security, and digital evidentiary forensics adhering to criminal justice and regulatory frameworks.',
    careerOpportunities: ['Cybersecurity Threat Analyst', 'Penetration Tester / Ethical Hacker', 'SOC Security Engineer', 'Digital Forensics Investigator', 'Information Security Officer'],
    requirements: { aps: 33, math: '60% (Mathematics)', science: '55% (Physical Sciences)', english: '60% (English HL/FAL)' }
  },
  {
    id: 'p6',
    code: 'BENG-MECH',
    name: 'BEng Mechanical & Mechatronics Engineering',
    faculty: 'Engineering & Built Environment',
    years: 4,
    credits: 480,
    nqf: 8,
    fee: 54000,
    description: 'Interdisciplinary engineering merging mechanical dynamics, robotics, automated sensory control, and computer-integrated manufacturing.',
    fullDescription: 'Students explore thermodynamics, continuum mechanics, sensor telemetry, microcontrollers, pneumatic actuators, CAD/CAM simulation, and autonomous robotics. The degree trains engineers capable of revolutionizing automated industrial assembly lines and advanced robotic mechanisms.',
    careerOpportunities: ['Mechatronics Engineer', 'Robotics Systems Specialist', 'Automation & Control Engineer', 'Mechanical Design Consultant', 'Industrial Production Manager'],
    requirements: { aps: 36, math: '75% (Mathematics)', science: '70% (Physical Sciences)', english: '60% (English HL/FAL)' }
  },
  {
    id: 'p7',
    code: 'BENG-EE',
    name: 'BSc Electrical & Electronics Engineering',
    faculty: 'Engineering & Built Environment',
    years: 4,
    credits: 480,
    nqf: 8,
    fee: 53000,
    description: 'Power the future through renewable smart electrical grids, telecommunication RF networks, microchip architecture, and embedded signal processing.',
    fullDescription: 'Focuses on electrical power systems, high-voltage substations, green energy distribution, analog and digital electronics, telecommunications, and digital signal processors (DSP). Graduates pioneer smart electrical networks and IoT electronics.',
    careerOpportunities: ['Electrical Power Engineer', 'Electronics Design Specialist', 'Renewable Grid Architect', 'Telecommunications Engineer', 'Embedded Firmware Developer'],
    requirements: { aps: 35, math: '70% (Mathematics)', science: '70% (Physical Sciences)', english: '60% (English HL/FAL)' }
  },
  {
    id: 'p8',
    code: 'BCOM-ACC',
    name: 'BCom Accounting Sciences (CA Stream)',
    faculty: 'Commerce & Management Sciences',
    years: 3,
    credits: 360,
    nqf: 7,
    fee: 44000,
    description: 'Accredited professional degree covering financial accounting, corporate taxation, managerial finance, and auditing standards.',
    fullDescription: 'The BCom Accounting Sciences CA Stream prepares candidates for professional qualification as Chartered Accountants (SA). It delivers deep immersion into International Financial Reporting Standards (IFRS), tax legislation, statutory auditing, risk analysis, and corporate finance governance.',
    careerOpportunities: ['Chartered Accountant (SA Candidate)', 'Financial Controller', 'Taxation Specialist', 'Forensic Auditor', 'Investment Banking Analyst'],
    requirements: { aps: 34, math: '65% (Mathematics)', science: 'Accounting 65% recommended', english: '60% (English HL/FAL)' }
  },
  {
    id: 'p9',
    code: 'BCOM-MKT',
    name: 'BCom Business Administration & Marketing',
    faculty: 'Commerce & Management Sciences',
    years: 3,
    credits: 360,
    nqf: 7,
    fee: 39500,
    description: 'Comprehensive business management curriculum covering global supply chain, omnichannel digital marketing, brand development, and strategic leadership.',
    fullDescription: 'Covers strategic enterprise leadership, market research methods, consumer behavioral psychology, digital growth marketing, corporate communications, and supply logistics. Students build business ventures and lead international commercial operations.',
    careerOpportunities: ['Brand Manager', 'Marketing Director', 'Commercial Operations Lead', 'Business Development Consultant', 'Corporate Strategy Specialist'],
    requirements: { aps: 30, math: '50% (Maths) or 65% (Maths Lit)', science: 'Not required', english: '60% (English HL/FAL)' }
  },
  {
    id: 'p10',
    code: 'BNURS-HONS',
    name: 'Bachelor of Nursing Science (Honours)',
    faculty: 'Health Sciences',
    years: 4,
    credits: 480,
    nqf: 8,
    fee: 47000,
    description: 'Professional healthcare qualification in comprehensive nursing care, acute clinical diagnostics, pharmacology, and healthcare management.',
    fullDescription: 'An integrated clinical healthcare curriculum encompassing human anatomy, clinical physiology, general nursing, community health nursing, midwifery, and psychiatric nursing science. Students complete extensive clinical ward rotations under registered preceptor guidance.',
    careerOpportunities: ['Registered Professional Nurse', 'Intensive Care Unit (ICU) Specialist', 'Nurse Clinical Educator', 'Community Health Director', 'Hospital Ward Administrator'],
    requirements: { aps: 33, math: '60% (Maths) or 70% (Maths Lit)', science: '65% (Life Sciences)', english: '65% (English HL/FAL)' }
  },
  {
    id: 'p11',
    code: 'BPHARM',
    name: 'Bachelor of Pharmacy (BPharm)',
    faculty: 'Health Sciences',
    years: 4,
    credits: 480,
    nqf: 8,
    fee: 51000,
    description: 'Expert training in medicinal chemistry, pharmacology, pharmaceutical manufacturing, drug therapeutics, and patient clinical consultations.',
    fullDescription: 'The BPharm program trains medication experts. It covers pharmacotherapy, sterile pharmaceutical manufacturing, drug delivery formulation, pharmacokinetics, hospital dispensary management, and patient medication compliance counseling in accordance with statutory health pharmacy councils.',
    careerOpportunities: ['Hospital Clinical Pharmacist', 'Community Pharmacist', 'Pharmaceutical Drug Developer', 'Regulatory Affairs Manager', 'Clinical Trials Coordinator'],
    requirements: { aps: 35, math: '65% (Mathematics)', science: '65% (Physical Sciences) & 65% (Life Sciences)', english: '65% (English HL/FAL)' }
  },
  {
    id: 'p12',
    code: 'LLB-LAW',
    name: 'Bachelor of Laws (LLB)',
    faculty: 'Law & Humanities',
    years: 4,
    credits: 480,
    nqf: 8,
    fee: 46000,
    description: 'Premier professional legal qualification covering constitutional rights, criminal law, corporate commercial transactions, and courtroom advocacy.',
    fullDescription: 'The LLB degree delivers comprehensive mastery of private law, public law, civil procedure, criminal litigation, commercial contracts, international human rights law, labor arbitration, and legal ethics. Students engage in practical moot court trials and legal clinic community practice.',
    careerOpportunities: ['Attorney / Legal Practitioner', 'Advocate at the Bar', 'Corporate Legal Counsel', 'Judicial Clerk / Magistrate', 'Legal Compliance Specialist'],
    requirements: { aps: 34, math: '55% (Maths or Maths Lit)', science: 'Not required', english: '70% (English HL/FAL)' }
  }
];

export const MODULES = [
  // 1. BSc Computer Science (p1) — Lectured by Prof. Sarah Dlamini (u2)
  { id: 'm1', code: 'CSC201', name: 'Data Structures & Algorithms', credits: 20, semester: 1, year: 2, programme: 'p1', lecturer: 'u2', capacity: 60, enrolled: 54 },
  { id: 'm2', code: 'CSC202', name: 'Database Systems & SQL', credits: 20, semester: 1, year: 2, programme: 'p1', lecturer: 'u2', capacity: 60, enrolled: 58 },
  { id: 'm3', code: 'CSC203', name: 'Operating Systems & Concurrency', credits: 20, semester: 2, year: 2, programme: 'p1', lecturer: 'u2', capacity: 55, enrolled: 49 },
  { id: 'm4', code: 'CSC101', name: 'Introduction to Programming (Python & C++)', credits: 20, semester: 1, year: 1, programme: 'p1', lecturer: 'u2', capacity: 80, enrolled: 78 },
  { id: 'm5', code: 'MAT201', name: 'Discrete Mathematics & Logic', credits: 20, semester: 1, year: 2, programme: 'p1', lecturer: 'u2', capacity: 60, enrolled: 52 },
  
  // 2. BEng Software Engineering (p2) — Lectured by Dr. Marcus Vance (u7)
  { id: 'm6', code: 'SEN101', name: 'Software Engineering Principles', credits: 20, semester: 1, year: 1, programme: 'p2', lecturer: 'u7', capacity: 60, enrolled: 45 },
  { id: 'm7', code: 'SEN201', name: 'Design Patterns & Enterprise Architecture', credits: 20, semester: 1, year: 2, programme: 'p2', lecturer: 'u7', capacity: 50, enrolled: 40 },
  { id: 'm8', code: 'SEN301', name: 'Distributed Systems & Cloud DevOps', credits: 20, semester: 1, year: 3, programme: 'p2', lecturer: 'u7', capacity: 45, enrolled: 38 },

  // 3. BCom Information Systems (p3) — Lectured by Dr. Nomsa Buthelezi (u8)
  { id: 'm9', code: 'IFS101', name: 'Business Information Systems', credits: 20, semester: 1, year: 1, programme: 'p3', lecturer: 'u8', capacity: 70, enrolled: 65 },
  { id: 'm10', code: 'IFS201', name: 'Enterprise ERP & Business Process Modeling', credits: 20, semester: 1, year: 2, programme: 'p3', lecturer: 'u8', capacity: 60, enrolled: 55 },

  // 4. BSc Data Science & AI (p4) — Lectured by Prof. Kevin Naidoo (u9)
  { id: 'm11', code: 'DAT101', name: 'Introduction to Data Science & R', credits: 20, semester: 1, year: 1, programme: 'p4', lecturer: 'u9', capacity: 60, enrolled: 50 },
  { id: 'm12', code: 'DAT201', name: 'Machine Learning & Neural Networks', credits: 20, semester: 1, year: 2, programme: 'p4', lecturer: 'u9', capacity: 50, enrolled: 48 },

  // 5. BSc Cybersecurity (p5) — Lectured by Dr. Tariq Al-Mansoor (u10)
  { id: 'm13', code: 'SEC101', name: 'Network Security Fundamentals', credits: 20, semester: 1, year: 1, programme: 'p5', lecturer: 'u10', capacity: 55, enrolled: 42 },
  { id: 'm14', code: 'SEC201', name: 'Ethical Hacking & Penetration Testing', credits: 20, semester: 1, year: 2, programme: 'p5', lecturer: 'u10', capacity: 45, enrolled: 39 },

  // 6. BEng Mechanical & Mechatronics (p6) — Lectured by Prof. Pieter Van Der Merwe (u11)
  { id: 'm15', code: 'MEC101', name: 'Engineering Mechanics & Statics', credits: 20, semester: 1, year: 1, programme: 'p6', lecturer: 'u11', capacity: 60, enrolled: 52 },
  { id: 'm16', code: 'MEC201', name: 'Robotics, Sensors & Microcontrollers', credits: 20, semester: 1, year: 2, programme: 'p6', lecturer: 'u11', capacity: 50, enrolled: 44 },

  // 7. BSc Electrical & Electronics (p7) — Lectured by Dr. Elena Rostova (u12)
  { id: 'm17', code: 'ELE101', name: 'Circuit Analysis & Digital Logic', credits: 20, semester: 1, year: 1, programme: 'p7', lecturer: 'u12', capacity: 60, enrolled: 51 },
  { id: 'm18', code: 'ELE201', name: 'Electromagnetics & Power Grids', credits: 20, semester: 1, year: 2, programme: 'p7', lecturer: 'u12', capacity: 50, enrolled: 43 },

  // 8. BCom Accounting Sciences (p8) — Lectured by Prof. Siphiwe Khumalo (u13)
  { id: 'm19', code: 'ACC101', name: 'Financial Accounting 1A', credits: 20, semester: 1, year: 1, programme: 'p8', lecturer: 'u13', capacity: 80, enrolled: 75 },
  { id: 'm20', code: 'ACC201', name: 'Corporate Taxation & Auditing', credits: 20, semester: 1, year: 2, programme: 'p8', lecturer: 'u13', capacity: 70, enrolled: 68 },

  // 9. BCom Business Administration & Marketing (p9) — Lectured by Dr. Amanda Venter (u14)
  { id: 'm21', code: 'BUS101', name: 'Principles of Business Management', credits: 20, semester: 1, year: 1, programme: 'p9', lecturer: 'u14', capacity: 90, enrolled: 85 },
  { id: 'm22', code: 'MKT201', name: 'Strategic Brand Marketing & Consumer Insights', credits: 20, semester: 1, year: 2, programme: 'p9', lecturer: 'u14', capacity: 80, enrolled: 72 },

  // 10. Bachelor of Nursing Science (p10) — Lectured by Dr. Thandiwe Mabaso (u15)
  { id: 'm23', code: 'NUR101', name: 'Human Anatomy & Clinical Physiology', credits: 20, semester: 1, year: 1, programme: 'p10', lecturer: 'u15', capacity: 50, enrolled: 48 },
  { id: 'm24', code: 'NUR201', name: 'Acute Clinical Nursing Practice & Pharmacology', credits: 20, semester: 1, year: 2, programme: 'p10', lecturer: 'u15', capacity: 45, enrolled: 42 },

  // 11. Bachelor of Pharmacy (p11) — Lectured by Prof. David Chen (u16)
  { id: 'm25', code: 'PHA101', name: 'Pharmaceutical Chemistry & Bio-organic Systems', credits: 20, semester: 1, year: 1, programme: 'p11', lecturer: 'u16', capacity: 50, enrolled: 46 },
  { id: 'm26', code: 'PHA201', name: 'Clinical Pharmacotherapy & Drug Delivery', credits: 20, semester: 1, year: 2, programme: 'p11', lecturer: 'u16', capacity: 45, enrolled: 41 },

  // 12. Bachelor of Laws (p12) — Lectured by Adv. Lindiwe Sisulu (u17)
  { id: 'm27', code: 'LAW101', name: 'South African Constitutional & Criminal Law', credits: 20, semester: 1, year: 1, programme: 'p12', lecturer: 'u17', capacity: 75, enrolled: 70 },
  { id: 'm28', code: 'LAW201', name: 'Commercial Contracts, Company Law & Dispute Resolution', credits: 20, semester: 1, year: 2, programme: 'p12', lecturer: 'u17', capacity: 65, enrolled: 62 },
];

export const ENROLMENTS = [
  // Student u3 (Thabo Nkosi) - BSc Computer Science (p1)
  { id: 'e1', studentId: 'u3', moduleId: 'm1', status: 'active' },
  { id: 'e2', studentId: 'u3', moduleId: 'm2', status: 'active' },
  { id: 'e3', studentId: 'u3', moduleId: 'm5', status: 'active' },
  
  // Student u5 (Thembi Sithole) - BSc Computer Science (p1)
  { id: 'e4', studentId: 'u5', moduleId: 'm1', status: 'active' },
  { id: 'e5', studentId: 'u5', moduleId: 'm2', status: 'active' },
  
  // Student u6 (Ayanda Mthembu) - BEng Software Engineering (p2)
  { id: 'e6', studentId: 'u6', moduleId: 'm6', status: 'active' },
  { id: 'e7', studentId: 'u6', moduleId: 'm7', status: 'active' },

  // Additional enrolments across programmes for cross-course lecturer visibility
  { id: 'e8', studentId: 'u3', moduleId: 'm9', status: 'active' },
  { id: 'e9', studentId: 'u5', moduleId: 'm11', status: 'active' },
  { id: 'e10', studentId: 'u6', moduleId: 'm13', status: 'active' },
  { id: 'e11', studentId: 'u3', moduleId: 'm15', status: 'active' },
  { id: 'e12', studentId: 'u5', moduleId: 'm17', status: 'active' },
  { id: 'e13', studentId: 'u6', moduleId: 'm19', status: 'active' },
  { id: 'e14', studentId: 'u3', moduleId: 'm21', status: 'active' },
  { id: 'e15', studentId: 'u5', moduleId: 'm23', status: 'active' },
  { id: 'e16', studentId: 'u6', moduleId: 'm25', status: 'active' },
  { id: 'e17', studentId: 'u3', moduleId: 'm27', status: 'active' },
];

export const ASSESSMENTS = [
  // Computer Science
  { id: 'a1', moduleId: 'm1', title: 'Assignment 1: Sorting Algorithms', type: 'assignment', dueDate: '2025-03-15', totalMarks: 50, weight: 20 },
  { id: 'a2', moduleId: 'm1', title: 'Mid-Semester Test', type: 'test', dueDate: '2025-04-10', totalMarks: 100, weight: 30 },
  { id: 'a3', moduleId: 'm1', title: 'Assignment 2: Tree Traversals', type: 'assignment', dueDate: '2025-04-30', totalMarks: 50, weight: 20 },
  { id: 'a4', moduleId: 'm1', title: 'Final Examination', type: 'exam', dueDate: '2025-06-15', totalMarks: 100, weight: 30 },
  { id: 'a5', moduleId: 'm2', title: 'SQL Project', type: 'assignment', dueDate: '2025-03-20', totalMarks: 100, weight: 25 },
  { id: 'a6', moduleId: 'm2', title: 'Mid-Semester Test', type: 'test', dueDate: '2025-04-12', totalMarks: 100, weight: 35 },
  { id: 'a7', moduleId: 'm2', title: 'Final Exam', type: 'exam', dueDate: '2025-06-18', totalMarks: 100, weight: 40 },

  // Software Engineering
  { id: 'a8', moduleId: 'm6', title: 'Software Specification Document', type: 'assignment', dueDate: '2025-03-22', totalMarks: 100, weight: 30 },
  { id: 'a9', moduleId: 'm6', title: 'Midterm Code Review', type: 'test', dueDate: '2025-04-15', totalMarks: 100, weight: 30 },

  // Information Systems
  { id: 'a10', moduleId: 'm9', title: 'ERP Case Study Analysis', type: 'assignment', dueDate: '2025-03-25', totalMarks: 50, weight: 25 },
  { id: 'a11', moduleId: 'm9', title: 'Business Process Term Test', type: 'test', dueDate: '2025-04-18', totalMarks: 100, weight: 35 },

  // Data Science
  { id: 'a12', moduleId: 'm11', title: 'R Statistical Analysis Lab', type: 'assignment', dueDate: '2025-03-28', totalMarks: 50, weight: 20 },
  { id: 'a13', moduleId: 'm12', title: 'Neural Network Model Benchmark', type: 'assignment', dueDate: '2025-04-20', totalMarks: 100, weight: 40 },

  // Cybersecurity
  { id: 'a14', moduleId: 'm13', title: 'Wireshark Packet Capture Report', type: 'assignment', dueDate: '2025-03-30', totalMarks: 50, weight: 25 },
  { id: 'a15', moduleId: 'm14', title: 'Capture The Flag Penetration Lab', type: 'test', dueDate: '2025-04-22', totalMarks: 100, weight: 35 },

  // Mechanical & Mechatronics
  { id: 'a16', moduleId: 'm15', title: 'Bridge Truss Stress Analysis', type: 'assignment', dueDate: '2025-03-18', totalMarks: 50, weight: 20 },
  { id: 'a17', moduleId: 'm16', title: 'Microcontroller Robotics Demo', type: 'test', dueDate: '2025-04-25', totalMarks: 100, weight: 40 },

  // Electrical & Electronics
  { id: 'a18', moduleId: 'm17', title: 'Oscilloscope Circuit Lab', type: 'assignment', dueDate: '2025-03-21', totalMarks: 50, weight: 25 },
  { id: 'a19', moduleId: 'm18', title: 'Grid Transmission Term Test', type: 'test', dueDate: '2025-04-19', totalMarks: 100, weight: 35 },

  // Accounting Sciences
  { id: 'a20', moduleId: 'm19', title: 'Financial Statement Reconciliation', type: 'assignment', dueDate: '2025-03-19', totalMarks: 100, weight: 30 },
  { id: 'a21', moduleId: 'm20', title: 'Corporate Tax Assessment Exam', type: 'test', dueDate: '2025-04-24', totalMarks: 100, weight: 40 },

  // Business Administration
  { id: 'a22', moduleId: 'm21', title: 'Corporate Governance Essay', type: 'assignment', dueDate: '2025-03-17', totalMarks: 50, weight: 25 },
  { id: 'a23', moduleId: 'm22', title: 'Omnichannel Marketing Strategy', type: 'assignment', dueDate: '2025-04-21', totalMarks: 100, weight: 35 },

  // Nursing Science
  { id: 'a24', moduleId: 'm23', title: 'Human Anatomy OSCE Practical', type: 'test', dueDate: '2025-03-24', totalMarks: 100, weight: 40 },
  { id: 'a25', moduleId: 'm24', title: 'Clinical Pharmacology Drug Calc', type: 'test', dueDate: '2025-04-26', totalMarks: 100, weight: 30 },

  // Pharmacy
  { id: 'a26', moduleId: 'm25', title: 'Bio-Organic Drug Synthesis Lab', type: 'assignment', dueDate: '2025-03-26', totalMarks: 50, weight: 25 },
  { id: 'a27', moduleId: 'm26', title: 'Pharmacotherapy Prescription Review', type: 'test', dueDate: '2025-04-28', totalMarks: 100, weight: 35 },

  // Law
  { id: 'a28', moduleId: 'm27', title: 'Constitutional Court Case Critique', type: 'assignment', dueDate: '2025-03-27', totalMarks: 100, weight: 30 },
  { id: 'a29', moduleId: 'm28', title: 'Commercial Contract Drafting Moot', type: 'test', dueDate: '2025-04-29', totalMarks: 100, weight: 40 },
];

export const GRADES = [
  { id: 'g1', assessmentId: 'a1', studentId: 'u3', mark: 38, feedback: 'Good work on bubble sort, but QuickSort implementation has issues.' },
  { id: 'g2', assessmentId: 'a2', studentId: 'u3', mark: 52, feedback: 'Struggled with recursion. Please attend tutoring sessions.' },
  { id: 'g3', assessmentId: 'a5', studentId: 'u3', mark: 71, feedback: 'Well-structured SQL queries. Good use of joins.' },
  { id: 'g4', assessmentId: 'a1', studentId: 'u5', mark: 28, feedback: 'Missing critical sections. Please resubmit.' },
  { id: 'g5', assessmentId: 'a2', studentId: 'u5', mark: 41, feedback: 'Very concerning result. Come to office hours immediately.' },
  { id: 'g6', assessmentId: 'a5', studentId: 'u5', mark: 35, feedback: 'SQL queries show fundamental misunderstanding.' },
  { id: 'g7', assessmentId: 'a8', studentId: 'u6', mark: 78, feedback: 'Comprehensive requirements documentation and clean architectural diagrams.' },
  { id: 'g8', assessmentId: 'a10', studentId: 'u3', mark: 65, feedback: 'Solid business analysis of ERP workflows.' },
  { id: 'g9', assessmentId: 'a14', studentId: 'u6', mark: 84, feedback: 'Excellent packet dissection and malicious handshake detection.' },
  { id: 'g10', assessmentId: 'a20', studentId: 'u6', mark: 72, feedback: 'Accurate balance sheet adjustments and IFRS compliance notes.' },
  { id: 'g11', assessmentId: 'a28', studentId: 'u3', mark: 68, feedback: 'Well-reasoned legal jurisprudence application.' }
];

export const ATTENDANCE = [
  { id: 'at1', studentId: 'u3', moduleId: 'm1', attended: 18, total: 24, percentage: 75 },
  { id: 'at2', studentId: 'u3', moduleId: 'm2', attended: 22, total: 24, percentage: 91.7 },
  { id: 'at3', studentId: 'u5', moduleId: 'm1', attended: 12, total: 24, percentage: 50 },
  { id: 'at4', studentId: 'u5', moduleId: 'm2', attended: 14, total: 24, percentage: 58.3 },
  { id: 'at5', studentId: 'u6', moduleId: 'm6', attended: 20, total: 22, percentage: 90.9 },
  { id: 'at6', studentId: 'u3', moduleId: 'm9', attended: 16, total: 18, percentage: 88.9 },
  { id: 'at7', studentId: 'u6', moduleId: 'm13', attended: 17, total: 18, percentage: 94.4 },
];

export const RISK_CASES = [
  {
    id: 'rc1', studentId: 'u3', status: 'review', priority: 'medium',
    triggers: ['Low assessment average (58%)', 'Attendance at 75% - near threshold'],
    createdAt: '2025-04-15', assignedTo: 'u4',
    interventions: [
      { id: 'i1', date: '2025-04-16', action: 'Email sent to student', by: 'u4', outcome: 'Student responded, scheduled consultation' },
    ],
    nextFollowUp: '2025-05-01'
  },
  {
    id: 'rc2', studentId: 'u5', status: 'high', priority: 'high',
    triggers: ['Assessment average 34% — below 50% pass mark', 'Attendance at 50% — below 75% threshold', '2 missed assignment deadlines'],
    createdAt: '2025-04-14', assignedTo: 'u4',
    interventions: [
      { id: 'i2', date: '2025-04-14', action: 'Urgent email sent', by: 'u4', outcome: 'Awaiting response' },
    ],
    nextFollowUp: '2025-04-20'
  },
];

export const MESSAGES = [
  {
    id: 'msg1', conversationId: 'conv1', fromId: 'u3', toId: 'u2',
    subject: 'Question about Assignment 2',
    body: 'Good afternoon Prof Dlamini, I am struggling with the tree traversal implementation. Could you point me to some resources?',
    timestamp: '2025-04-20T10:30:00', read: true
  },
  {
    id: 'msg2', conversationId: 'conv1', fromId: 'u2', toId: 'u3',
    subject: 'Re: Question about Assignment 2',
    body: 'Hi Thabo, thank you for reaching out. I recommend reviewing Chapter 7 in the textbook, specifically pages 145-160 on in-order traversal. Also attend the Thursday tutorial session at 14:00 in Lab 3. Let me know if you need further assistance.',
    timestamp: '2025-04-20T14:15:00', read: true
  },
  {
    id: 'msg3', conversationId: 'conv2', fromId: 'u4', toId: 'u3',
    subject: 'Academic Support Check-In',
    body: 'Hi Thabo, I am your assigned student success officer. I noticed your recent assessment results and would like to schedule a consultation to help develop an academic support plan. When are you available this week?',
    timestamp: '2025-04-16T09:00:00', read: false
  },
  {
    id: 'msg4', conversationId: 'conv3', fromId: 'u6', toId: 'u7',
    subject: 'SEN101 Design Patterns Inquiry',
    body: 'Dear Dr. Vance, could you clarify whether we should apply the Observer or Pub/Sub pattern for the architecture deliverable?',
    timestamp: '2025-04-22T11:00:00', read: true
  },
  {
    id: 'msg5', conversationId: 'conv3', fromId: 'u7', toId: 'u6',
    subject: 'Re: SEN101 Design Patterns Inquiry',
    body: 'Hi Ayanda, either pattern is acceptable provided you justify your decoupling strategy in the architectural trade-off document. Good progress!',
    timestamp: '2025-04-22T14:30:00', read: true
  }
];

export const NOTIFICATIONS = [
  { id: 'n1', userId: 'u3', type: 'warning', title: 'Assignment Due Soon', body: 'CSC201 Assignment 2 is due in 3 days.', read: false, timestamp: '2025-04-27T08:00:00' },
  { id: 'n2', userId: 'u3', type: 'info', title: 'Grade Posted', body: 'Your CSC202 SQL Project grade has been published.', read: false, timestamp: '2025-04-26T16:30:00' },
  { id: 'n3', userId: 'u3', type: 'danger', title: 'Student Success Alert', body: 'Your academic success officer has sent you a message.', read: false, timestamp: '2025-04-16T09:01:00' },
  { id: 'n4', userId: 'u2', type: 'warning', title: 'At-Risk Student', body: 'Thembi Sithole (ST-1087) has been flagged for immediate review.', read: false, timestamp: '2025-04-14T08:00:00' },
  { id: 'n5', userId: 'u4', type: 'danger', title: 'High Risk Case', body: 'ST-1087 requires urgent intervention.', read: false, timestamp: '2025-04-14T08:01:00' },
  { id: 'n6', userId: 'u7', type: 'info', title: 'Term Submissions Opened', body: 'SEN101 Design Spec portal is now receiving student submissions.', read: false, timestamp: '2025-04-20T08:00:00' },
  { id: 'n7', userId: 'u10', type: 'warning', title: 'Cyber Lab Session', body: 'CTF Penetration Testing lab scheduled for Thursday 14:00.', read: false, timestamp: '2025-04-21T09:00:00' },
];

export const APPLICATIONS = [
  { id: 'app1', name: 'Lungelo Zwane', email: 'lungelo@gmail.com', programme: 'p1', status: 'under_review', submitted: '2025-03-01', docs: ['matric', 'id'], score: 82 },
  { id: 'app2', name: 'Nomvula Kgosi', email: 'nomvula@gmail.com', programme: 'p2', status: 'pending_docs', submitted: '2025-03-05', docs: ['matric'], score: 75 },
  { id: 'app3', name: 'Sipho Mahlangu', email: 'sipho@gmail.com', programme: 'p4', status: 'accepted', submitted: '2025-02-20', docs: ['matric','id','certificates'], score: 91 },
  { id: 'app4', name: 'Precious Moloi', email: 'precious@gmail.com', programme: 'p3', status: 'rejected', submitted: '2025-02-28', docs: ['matric','id'], score: 48 },
];

export const EMAIL_QUEUE = [
  { id: 'eq1', to: 'st1042@unisphere.com', subject: 'Assignment Due Reminder', status: 'delivered', sentAt: '2025-04-27T08:00:00', template: 'assignment_reminder' },
  { id: 'eq2', to: 'st1087@unisphere.com', subject: 'Academic Support Alert', status: 'delivered', sentAt: '2025-04-14T08:01:00', template: 'at_risk_alert' },
  { id: 'eq3', to: 'lungelo@gmail.com', subject: 'Application Under Review', status: 'queued', sentAt: null, template: 'application_status' },
  { id: 'eq4', to: 'nomvula@gmail.com', subject: 'Missing Documents Required', status: 'failed', sentAt: '2025-04-10T10:00:00', template: 'missing_docs', error: 'SMTP timeout', retries: 3 },
];

export const ANNOUNCEMENTS = [
  { id: 'an1', moduleId: 'm1', title: 'Mid-semester test venue change', body: 'The mid-semester test will be held in Hall B, not the lecture theatre. Bring your student card.', postedBy: 'u2', date: '2025-04-08' },
  { id: 'an2', moduleId: 'm2', title: 'Database project extension', body: 'Due to technical difficulties in Lab 4, the SQL project deadline has been extended by 48 hours. New deadline: 22 March 2025.', postedBy: 'u2', date: '2025-03-18' },
  { id: 'an3', moduleId: 'm6', title: 'DevOps cloud cluster credentials', body: 'AWS sandbox lab credentials for SEN101 have been provisioned. Check your institutional emails.', postedBy: 'u7', date: '2025-04-01' },
  { id: 'an4', moduleId: 'm13', title: 'Cyber Range CTF rules published', body: 'Please review ethical hacking guidelines before attending the Thursday penetration session.', postedBy: 'u10', date: '2025-04-10' },
  { id: 'an5', moduleId: 'm19', title: 'IFRS tax table updates 2025', body: 'Updated corporate tax tables have been uploaded to the course resource folder.', postedBy: 'u13', date: '2025-04-05' },
  { id: 'an6', moduleId: 'm27', title: 'Constitutional Moot Court pairings', body: 'Opposing council pairings and case briefs for the Constitutional court simulation are now live.', postedBy: 'u17', date: '2025-04-12' },
];

export const TIMETABLE = [
  // CSC
  { id: 't1', moduleId: 'm1', day: 'Monday', time: '08:00–10:00', room: 'CS Lab 2', type: 'lecture' },
  { id: 't2', moduleId: 'm1', day: 'Wednesday', time: '10:00–12:00', room: 'CS Lab 2', type: 'lecture' },
  { id: 't3', moduleId: 'm1', day: 'Thursday', time: '14:00–16:00', room: 'CS Lab 3', type: 'tutorial' },
  { id: 't4', moduleId: 'm2', day: 'Tuesday', time: '08:00–10:00', room: 'DB Lab 1', type: 'lecture' },
  { id: 't5', moduleId: 'm2', day: 'Friday', time: '10:00–12:00', room: 'DB Lab 1', type: 'lecture' },
  { id: 't6', moduleId: 'm5', day: 'Tuesday', time: '12:00–14:00', room: 'Maths 101', type: 'lecture' },
  { id: 't7', moduleId: 'm5', day: 'Thursday', time: '10:00–12:00', room: 'Maths 101', type: 'tutorial' },

  // Software Engineering
  { id: 't8', moduleId: 'm6', day: 'Monday', time: '11:00–13:00', room: 'Eng Lab 4', type: 'lecture' },
  { id: 't9', moduleId: 'm7', day: 'Wednesday', time: '14:00–16:00', room: 'Arch Studio 1', type: 'tutorial' },

  // Info Systems
  { id: 't10', moduleId: 'm9', day: 'Tuesday', time: '14:00–16:00', room: 'Commerce Hall A', type: 'lecture' },

  // Data Science
  { id: 't11', moduleId: 'm11', day: 'Thursday', time: '08:00–10:00', room: 'AI Cluster Lab', type: 'lecture' },

  // Cybersecurity
  { id: 't12', moduleId: 'm13', day: 'Wednesday', time: '08:00–10:00', room: 'Cyber Range', type: 'lecture' },

  // Mechanical
  { id: 't13', moduleId: 'm15', day: 'Friday', time: '08:00–10:00', room: 'Robotics Workshop', type: 'lecture' },

  // Electrical
  { id: 't14', moduleId: 'm17', day: 'Monday', time: '14:00–16:00', room: 'Circuits Lab 3', type: 'lecture' },

  // Accounting
  { id: 't15', moduleId: 'm19', day: 'Tuesday', time: '10:00–12:00', room: 'Audit Hall 2', type: 'lecture' },

  // Business
  { id: 't16', moduleId: 'm21', day: 'Thursday', time: '12:00–14:00', room: 'Business School 102', type: 'lecture' },

  // Nursing
  { id: 't17', moduleId: 'm23', day: 'Wednesday', time: '11:00–13:00', room: 'Clinical Anatomy Lab', type: 'practical' },

  // Pharmacy
  { id: 't18', moduleId: 'm25', day: 'Friday', time: '13:00–15:00', room: 'Pharm Lab 1', type: 'practical' },

  // Law
  { id: 't19', moduleId: 'm27', day: 'Monday', time: '16:00–18:00', room: 'Moot Courtroom', type: 'lecture' },
];
