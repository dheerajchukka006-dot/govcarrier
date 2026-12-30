export const INDIAN_STATES_AND_UTS = [
  'All India',
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
  'Andaman & Nicobar Islands',
  'Chandigarh',
  'Dadra & Nagar Haveli and Daman & Diu',
  'Delhi (NCT)',
  'Jammu & Kashmir',
  'Ladakh',
  'Lakshadweep',
  'Puducherry',
] as const;

export const RECRUITMENT_CATEGORIES = [
  { id: 'Central Government', label: 'Central Government', short: 'Central Govt', desc: 'UPSC, SSC, Ministries & Subordinate Offices', view: 'central' as const },
  { id: 'State Government', label: 'State Government', short: 'State Govt', desc: 'State PSCs, Boards, Revenue & Municipal', view: 'state' as const },
  { id: 'Defence', label: 'Defence', short: 'Defence', desc: 'Army, Navy, Air Force & Coast Guard Officers', view: 'defence' as const },
  { id: 'Army & Agniveer', label: 'Army & Agniveer', short: 'Agniveer', desc: 'Agnipath Scheme & Rally Entries', view: 'defence' as const },
  { id: 'Railways', label: 'Railways', short: 'Railways', desc: 'RRB, RRC Technical & Non-Technical Zones', view: 'railways' as const },
  { id: 'Banking', label: 'Banking', short: 'Banking', desc: 'RBI, SBI, IBPS, NABARD, SEBI & SIDBI', view: 'banking' as const },
  { id: 'PSU', label: 'PSU', short: 'PSUs', desc: 'ONGC, NTPC, IOCL, BHEL, Power Grid & HAL', view: 'psu' as const },
  { id: 'Research & Science', label: 'Research & Science', short: 'Research', desc: 'ISRO, DRDO, BARC, CSIR, ICAR & ICMR', view: 'explore' as const },
  { id: 'Healthcare', label: 'Healthcare', short: 'Healthcare', desc: 'AIIMS, ESIC, Nursing, Medical & Pharmacy', view: 'explore' as const },
  { id: 'Education', label: 'Education', short: 'Education', desc: 'KVS, NVS, IITs, NITs & Central Universities', view: 'explore' as const },
  { id: 'Engineering & Technical', label: 'Engineering & Technical', short: 'Engineering', desc: 'JE, AE, Scientists & Technical Cadres', view: 'explore' as const },
  { id: 'Police & Uniformed', label: 'Police & Uniformed', short: 'Police & CAPF', desc: 'CAPF, State Police, SI & Constable', view: 'explore' as const },
  { id: 'IT & Private Sector', label: 'IT & Private Sector', short: 'IT & Private', desc: 'Software, Engineering & Verified Private Drives', view: 'explore' as const },
  { id: 'Internships & Apprenticeships', label: 'Internships & Apprenticeships', short: 'Internships', desc: 'PSU Apprentices, Govt Internships & NATS/NAPS', view: 'explore' as const },
  { id: 'GATE & Competitive Exams', label: 'GATE & Competitive Exams', short: 'GATE & Exams', desc: 'GATE-linked PSU, M.Tech & National Fellowship Calls', view: 'explore' as const },
] as const;

export const QUALIFICATIONS = [
  { value: '8th', label: '8th Pass', rank: 1 },
  { value: '10th', label: '10th Pass / Matriculation', rank: 2 },
  { value: '12th', label: '12th Pass / Intermediate', rank: 3 },
  { value: 'ITI', label: 'ITI / Vocational', rank: 3.5 },
  { value: 'Diploma', label: 'Diploma / Polytechnic', rank: 4 },
  { value: 'Graduate', label: 'Undergraduate Degree (BA/BSc/BCom/BBA)', rank: 5 },
  { value: 'Engineering', label: 'B.E. / B.Tech / Engineering', rank: 5.5 },
  { value: 'Medical', label: 'MBBS / Nursing / Pharmacy', rank: 5.5 },
  { value: 'Law', label: 'LLB / Law', rank: 5.5 },
  { value: 'Postgraduate', label: 'Postgraduate (MA/MSc/MCom/MTech/MBA)', rank: 6 },
  { value: 'PhD', label: 'PhD / Doctoral Research', rank: 7 },
] as const;

export const EDUCATION_STREAMS = [
  'Any Stream',
  'MPC',
  'BiPC',
  'MEC',
  'CEC',
  'HEC',
  'Arts',
  'Commerce',
  'Science',
  'Engineering',
  'Computer Science / IT',
  'Electrical / Electronics',
  'Mechanical / Civil',
  'Medical / Nursing',
  'Law',
  'Teaching / B.Ed',
  'Technical / Trade',
] as const;

export const SEVENTH_CPC_LEVELS = [
  { level: 'Level 1', gradePay: '1800', entryBasic: 18000, maxBasic: 56900, typicalRoles: 'Group D, MTS, Track Maintainer, Helpers' },
  { level: 'Level 2', gradePay: '1900', entryBasic: 19900, maxBasic: 63200, typicalRoles: 'LDC, Junior Clerk, Constable, Technician Gr-III' },
  { level: 'Level 3', gradePay: '2000', entryBasic: 21700, maxBasic: 69100, typicalRoles: 'Head Constable, Sepoy, Agniveer Eq., Senior Clerk' },
  { level: 'Level 4', gradePay: '2400', entryBasic: 25500, maxBasic: 81100, typicalRoles: 'Postal Assistant, Tax Assistant, Stenographer Gr-D' },
  { level: 'Level 5', gradePay: '2800', entryBasic: 29200, maxBasic: 92300, typicalRoles: 'Auditor, Accountant, Senior Clerk cum Typist' },
  { level: 'Level 6', gradePay: '4200', entryBasic: 35400, maxBasic: 112400, typicalRoles: 'Junior Engineer, Sub-Inspector, Assistant, Nursing Officer' },
  { level: 'Level 7', gradePay: '4600', entryBasic: 44900, maxBasic: 142400, typicalRoles: 'Inspector (SSC CGL), Section Officer, Station Master' },
  { level: 'Level 8', gradePay: '4800', entryBasic: 47600, maxBasic: 151100, typicalRoles: 'Assistant Audit Officer, Senior Translation Officer' },
  { level: 'Level 9', gradePay: '5400 (PB-2)', entryBasic: 53100, maxBasic: 167800, typicalRoles: 'Group B Gazetted Entry, Superintendent' },
  { level: 'Level 10', gradePay: '5400 (PB-3)', entryBasic: 56100, maxBasic: 177500, typicalRoles: 'IAS/IPS/IFS Entry, Scientist B, Assistant Director' },
  { level: 'Level 11', gradePay: '6600', entryBasic: 67700, maxBasic: 208700, typicalRoles: 'Deputy Director, Scientist C, Senior Time Scale' },
  { level: 'Level 12', gradePay: '7600', entryBasic: 78800, maxBasic: 209200, typicalRoles: 'Joint Director, Scientist D, Under Secretary' },
  { level: 'Level 13', gradePay: '8700', entryBasic: 123100, maxBasic: 215900, typicalRoles: 'Director, Scientist E, Deputy Inspector General' },
  { level: 'Level 14', gradePay: '10000', entryBasic: 144200, maxBasic: 218200, typicalRoles: 'Joint Secretary, Scientist F, Inspector General' },
] as const;

export interface SeedOrganisation {
  id: string;
  name: string;
  shortName: string;
  category: string;
  jurisdiction: 'central' | 'state';
  state: string;
  officialUrl: string;
  recruitmentUrl: string;
  description: string;
  department: string;
}

export const CANONICAL_INDIAN_ORGANISATIONS: SeedOrganisation[] = [
  { id: 'upsc', name: 'Union Public Service Commission', shortName: 'UPSC', category: 'Central Government', jurisdiction: 'central', state: 'All India', officialUrl: 'https://upsc.gov.in', recruitmentUrl: 'https://upsc.gov.in/examinations/active-exams', description: 'Civil Services, NDA, CDS, CAPF, Engineering Services, and central recruitment.', department: 'Constitutional Body' },
  { id: 'ssc', name: 'Staff Selection Commission', shortName: 'SSC', category: 'Central Government', jurisdiction: 'central', state: 'All India', officialUrl: 'https://ssc.gov.in', recruitmentUrl: 'https://ssc.gov.in/home/notice-board', description: 'CGL, CHSL, MTS, GD Constable, CPO, JE, and Selection Posts.', department: 'DoPT, Government of India' },
  { id: 'rrb', name: 'Railway Recruitment Boards', shortName: 'RRB', category: 'Railways', jurisdiction: 'central', state: 'All India', officialUrl: 'https://indianrailways.gov.in', recruitmentUrl: 'https://www.rrbcdg.gov.in', description: 'NTPC, ALP, Technician, Junior Engineer, and RPF recruitment across zones.', department: 'Ministry of Railways' },
  { id: 'indian-army', name: 'Indian Army', shortName: 'Army', category: 'Army & Agniveer', jurisdiction: 'central', state: 'All India', officialUrl: 'https://joinindianarmy.nic.in', recruitmentUrl: 'https://joinindianarmy.nic.in/Bravo/Default.aspx', description: 'Permanent Commission, Short Service Commission, and Agniveer rallies.', department: 'Ministry of Defence' },
  { id: 'indian-navy', name: 'Indian Navy', shortName: 'Navy', category: 'Defence', jurisdiction: 'central', state: 'All India', officialUrl: 'https://www.joinindiannavy.gov.in', recruitmentUrl: 'https://www.joinindiannavy.gov.in/en/event/entry-calendar.html', description: 'Naval officers, Agniveer SSR/MR, and civilian technical cadres.', department: 'Ministry of Defence' },
  { id: 'indian-air-force', name: 'Indian Air Force', shortName: 'IAF', category: 'Defence', jurisdiction: 'central', state: 'All India', officialUrl: 'https://indianairforce.nic.in', recruitmentUrl: 'https://afcat.cdac.in', description: 'AFCAT officers, Agniveer Vayu, and Air Force civilian posts.', department: 'Ministry of Defence' },
  { id: 'coast-guard', name: 'Indian Coast Guard', shortName: 'ICG', category: 'Defence', jurisdiction: 'central', state: 'All India', officialUrl: 'https://joinindiancoastguard.cdac.in', recruitmentUrl: 'https://joinindiancoastguard.cdac.in', description: 'Assistant Commandant, Navik GD/DB, and Yantrik entries.', department: 'Ministry of Defence' },
  { id: 'rbi', name: 'Reserve Bank of India', shortName: 'RBI', category: 'Banking', jurisdiction: 'central', state: 'All India', officialUrl: 'https://www.rbi.org.in', recruitmentUrl: 'https://opportunities.rbi.org.in', description: 'Grade B Officers, Assistant, Specialist Officers, and Security Guards.', department: 'Central Bank of India' },
  { id: 'sbi', name: 'State Bank of India', shortName: 'SBI', category: 'Banking', jurisdiction: 'central', state: 'All India', officialUrl: 'https://sbi.co.in', recruitmentUrl: 'https://sbi.co.in/web/careers/current-openings', description: 'PO, Junior Associate (Clerk), Specialist Cadre Officers, and Apprentices.', department: 'Public Sector Bank' },
  { id: 'ibps', name: 'Institute of Banking Personnel Selection', shortName: 'IBPS', category: 'Banking', jurisdiction: 'central', state: 'All India', officialUrl: 'https://www.ibps.in', recruitmentUrl: 'https://www.ibps.in/index.php/notification/', description: 'Common recruitment for Public Sector Banks and RRBs (PO, Clerk, SO).', department: 'Autonomous Agency' },
  { id: 'nabard', name: 'NABARD', shortName: 'NABARD', category: 'Banking', jurisdiction: 'central', state: 'All India', officialUrl: 'https://www.nabard.org', recruitmentUrl: 'https://www.nabard.org/careers-notices1.aspx', description: 'Grade A, Grade B, and Development Assistant opportunities.', department: 'Development Financial Institution' },
  { id: 'sebi', name: 'Securities and Exchange Board of India', shortName: 'SEBI', category: 'Banking', jurisdiction: 'central', state: 'All India', officialUrl: 'https://www.sebi.gov.in', recruitmentUrl: 'https://www.sebi.gov.in/sebiweb/other/OtherAction.do?doRecognisedFpi=yes&intmId=14', description: 'Officer Grade A (General, Legal, IT, Research, Official Language).', department: 'Securities Regulator' },
  { id: 'isro', name: 'Indian Space Research Organisation', shortName: 'ISRO', category: 'Research & Science', jurisdiction: 'central', state: 'All India', officialUrl: 'https://www.isro.gov.in', recruitmentUrl: 'https://www.isro.gov.in/Careers.html', description: 'Scientist/Engineer SC, Technical Assistants, and research fellowships.', department: 'Department of Space' },
  { id: 'drdo', name: 'Defence Research and Development Organisation', shortName: 'DRDO', category: 'Research & Science', jurisdiction: 'central', state: 'All India', officialUrl: 'https://www.drdo.gov.in', recruitmentUrl: 'https://www.drdo.gov.in/drdo/careers', description: 'RAC Scientists, CEPTAM STA-B, Technicians, and Apprentices.', department: 'Ministry of Defence' },
  { id: 'barc', name: 'Bhabha Atomic Research Centre', shortName: 'BARC', category: 'Research & Science', jurisdiction: 'central', state: 'All India', officialUrl: 'https://www.barc.gov.in', recruitmentUrl: 'https://www.barc.gov.in/careers/', description: 'Scientific Officers, Stipendiary Trainees, and Technical Officers.', department: 'Department of Atomic Energy' },
  { id: 'ongc', name: 'Oil and Natural Gas Corporation', shortName: 'ONGC', category: 'PSU', jurisdiction: 'central', state: 'All India', officialUrl: 'https://ongcindia.com', recruitmentUrl: 'https://ongcindia.com/web/eng/career', description: 'Graduate Trainees, Engineering Executives, and Apprentices.', department: 'Maharatna PSU' },
  { id: 'ntpc', name: 'NTPC Limited', shortName: 'NTPC', category: 'PSU', jurisdiction: 'central', state: 'All India', officialUrl: 'https://www.ntpc.co.in', recruitmentUrl: 'https://careers.ntpc.co.in', description: 'Engineering Executive Trainees, Diploma Trainees, and Experienced Engineers.', department: 'Maharatna PSU' },
  { id: 'iocl', name: 'Indian Oil Corporation Limited', shortName: 'IOCL', category: 'PSU', jurisdiction: 'central', state: 'All India', officialUrl: 'https://iocl.com', recruitmentUrl: 'https://iocl.com/latest-job-opening', description: 'Officers, Junior Engineering Assistants, and Trade Apprentices.', department: 'Maharatna PSU' },
  { id: 'bhel', name: 'Bharat Heavy Electricals Limited', shortName: 'BHEL', category: 'PSU', jurisdiction: 'central', state: 'All India', officialUrl: 'https://www.bhel.com', recruitmentUrl: 'https://careers.bhel.in', description: 'Engineer Trainees, Supervisor Trainees, and Artisan recruitment.', department: 'Maharatna PSU' },
  { id: 'powergrid', name: 'Power Grid Corporation of India', shortName: 'POWERGRID', category: 'PSU', jurisdiction: 'central', state: 'All India', officialUrl: 'https://www.powergrid.in', recruitmentUrl: 'https://www.powergrid.in/en/job-opportunities', description: 'Field Engineers, Diploma Trainees, and Executive Trainees.', department: 'Maharatna PSU' },
  { id: 'hal', name: 'Hindustan Aeronautics Limited', shortName: 'HAL', category: 'PSU', jurisdiction: 'central', state: 'All India', officialUrl: 'https://hal-india.co.in', recruitmentUrl: 'https://hal-india.co.in/career', description: 'Design/Management Trainees, Diploma Technicians, and Apprentices.', department: 'Defence PSU' },
  { id: 'india-post', name: 'India Post', shortName: 'India Post', category: 'Central Government', jurisdiction: 'central', state: 'All India', officialUrl: 'https://www.indiapost.gov.in', recruitmentUrl: 'https://indiapostgdsonline.gov.in', description: 'Gramin Dak Sevak (GDS), Postman, and Postal Assistant cycles.', department: 'Department of Posts' },
  { id: 'aiims', name: 'All India Institute of Medical Sciences', shortName: 'AIIMS', category: 'Healthcare', jurisdiction: 'central', state: 'All India', officialUrl: 'https://www.aiims.edu', recruitmentUrl: 'https://www.aiimsexams.ac.in', description: 'NORCET Nursing Officer, Faculty, Medical Residents, and CRE posts.', department: 'Ministry of Health & Family Welfare' },
  { id: 'kvs', name: 'Kendriya Vidyalaya Sangathan', shortName: 'KVS', category: 'Education', jurisdiction: 'central', state: 'All India', officialUrl: 'https://kvsangathan.nic.in', recruitmentUrl: 'https://kvsangathan.nic.in/announcement', description: 'PGT, TGT, PRT Teachers, Librarians, and Non-Teaching staff.', department: 'Ministry of Education' },
  { id: 'appsc', name: 'Andhra Pradesh Public Service Commission', shortName: 'APPSC', category: 'State Government', jurisdiction: 'state', state: 'Andhra Pradesh', officialUrl: 'https://psc.ap.gov.in', recruitmentUrl: 'https://psc.ap.gov.in/UI/Notifications.aspx', description: 'Group I, II, III, IV, AEE, JL/DL, and AP state department posts.', department: 'Government of Andhra Pradesh' },
  { id: 'tgpsc', name: 'Telangana Public Service Commission', shortName: 'TGPSC', category: 'State Government', jurisdiction: 'state', state: 'Telangana', officialUrl: 'https://www.tgpsc.gov.in', recruitmentUrl: 'https://www.tgpsc.gov.in/Notifications.aspx', description: 'Group I, II, III, IV, Hostel Welfare, and Telangana engineering posts.', department: 'Government of Telangana' },
  { id: 'uppsc', name: 'Uttar Pradesh Public Service Commission', shortName: 'UPPSC', category: 'State Government', jurisdiction: 'state', state: 'Uttar Pradesh', officialUrl: 'https://uppsc.up.nic.in', recruitmentUrl: 'https://uppsc.up.nic.in/CandidatePages/Notifications.aspx', description: 'PCS, RO/ARO, Staff Nurse, Assistant Engineer, and state services.', department: 'Government of Uttar Pradesh' },
  { id: 'mpsc', name: 'Maharashtra Public Service Commission', shortName: 'MPSC', category: 'State Government', jurisdiction: 'state', state: 'Maharashtra', officialUrl: 'https://mpsc.gov.in', recruitmentUrl: 'https://mpsc.gov.in/adv_notification', description: 'Rajyaseva, Combined Group B/C, Engineering, and state cadres.', department: 'Government of Maharashtra' },
  { id: 'tnpsc', name: 'Tamil Nadu Public Service Commission', shortName: 'TNPSC', category: 'State Government', jurisdiction: 'state', state: 'Tamil Nadu', officialUrl: 'https://www.tnpsc.gov.in', recruitmentUrl: 'https://www.tnpsc.gov.in/English/Notification.aspx', description: 'Group I, II, IIA, IV, Combined Technical Services.', department: 'Government of Tamil Nadu' },
  { id: 'kpsc', name: 'Karnataka Public Service Commission', shortName: 'KPSC', category: 'State Government', jurisdiction: 'state', state: 'Karnataka', officialUrl: 'https://kpsc.kar.nic.in', recruitmentUrl: 'https://kpsc.kar.nic.in/notifications.html', description: 'KAS Gazetted Probationers, FDA, SDA, and state departmental recruitment.', department: 'Government of Karnataka' },
];
