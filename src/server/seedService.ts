import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  academicSessions,
  attendance,
  authorizedPickups,
  classes,
  dailyDiaries,
  enrollments,
  examinations,
  examinationSubjects,
  expenses,
  feeTypes,
  gradingScales,
  guardians,
  homework,
  invoiceItems,
  invoices,
  kindergartenAssessments,
  marks,
  notices,
  payments,
  payrollRecords,
  routines,
  schools,
  schoolSettings,
  sections,
  shifts,
  staff,
  studentGuardians,
  students,
  subjects,
  subscriptionPlans,
  subscriptions,
  teacherAssignments,
  userRoles,
} from '../db/schema.ts';
import { computeSubjectGrade, DEFAULT_NCTB_GRADING_RULES } from '../lib/grading.ts';

export async function ensureSubscriptionPlansSeeded() {
  const existing = await db.select().from(subscriptionPlans).limit(1);
  if (existing.length > 0) return;

  await db.insert(subscriptionPlans).values([
    {
      code: 'basic',
      name: 'Basic School Plan',
      nameBn: 'বেসিক স্কুল প্ল্যান',
      priceBdt: 1500,
      billingCycle: 'monthly',
      studentLimit: 250,
      featuresJson: ['Student Management', 'Daily & Offline Attendance', 'Tuition Fees & Receipts', 'School Notices'],
      isActive: true,
    },
    {
      code: 'standard',
      name: 'Standard Academic Plan',
      nameBn: 'স্ট্যান্ডার্ড একাডেমিক প্ল্যান',
      priceBdt: 3000,
      billingCycle: 'monthly',
      studentLimit: 750,
      featuresJson: [
        'All Basic Features',
        'Examinations & NCTB GPA',
        'Homework & Class Routine',
        'Guardian & Student Portals',
      ],
      isActive: true,
    },
    {
      code: 'premium',
      name: 'Premium Institution Plan',
      nameBn: 'প্রিমিয়াম ইনস্টিটিউশন প্ল্যান',
      priceBdt: 5500,
      billingCycle: 'monthly',
      studentLimit: 2500,
      featuresJson: [
        'All Standard Features',
        'SMS Gateway & Push Alerts',
        'Staff HR & Monthly Payroll',
        'Accounting & Expense Ledger',
        'Printable Certificates & ID Cards',
      ],
      isActive: true,
    },
  ]);
}

export async function scaffoldSchoolDefaults(params: {
  schoolId: number;
  schoolType: 'kindergarten' | 'high_school' | 'combined';
  ownerEmail: string;
  ownerUserId: number;
  ownerName: string;
}) {
  const { schoolId, schoolType, ownerEmail, ownerUserId, ownerName } = params;

  await db.insert(schoolSettings).values({
    schoolId,
    currency: 'BDT',
    timezone: 'Asia/Dhaka',
    defaultLanguage: 'en',
    smsProvider: 'none',
    smsEnabled: false,
    paymentGateway: 'manual_bkash_cash',
    enableKindergartenNumericMarks: false,
  });

  const [session] = await db
    .insert(academicSessions)
    .values({
      schoolId,
      name: '2026',
      startDate: '2026-01-01',
      endDate: '2026-12-31',
      isCurrent: true,
    })
    .returning();

  const [morningShift, dayShift] = await db
    .insert(shifts)
    .values([
      { schoolId, name: 'Morning', nameBn: 'প্রভাতি', startTime: '08:00', endTime: '12:00' },
      { schoolId, name: 'Day', nameBn: 'দিবা', startTime: '12:30', endTime: '16:30' },
    ])
    .returning();

  const [scale] = await db
    .insert(gradingScales)
    .values({
      schoolId,
      name: 'Bangladesh NCTB Standard (2026)',
      rulesJson: DEFAULT_NCTB_GRADING_RULES,
      fourthSubjectThreshold: '2.00',
      isDefault: true,
    })
    .returning();

  // Assign creator as Principal
  await db
    .insert(userRoles)
    .values({
      userId: ownerUserId,
      email: ownerEmail.toLowerCase(),
      schoolId,
      role: 'principal',
      isActive: true,
    })
    .onConflictDoNothing();

  // Seed Classes based on schoolType
  const kgClasses = [
    { name: 'Play Group', nameBn: 'প্লে গ্রুপ', levelOrder: 1, category: 'kindergarten', hasGroups: false },
    { name: 'Nursery', nameBn: 'নার্সারি', levelOrder: 2, category: 'kindergarten', hasGroups: false },
    { name: 'KG', nameBn: 'কেজি', levelOrder: 3, category: 'kindergarten', hasGroups: false },
    { name: 'Class 1', nameBn: 'প্রথম শ্রেণি', levelOrder: 4, category: 'kindergarten', hasGroups: false },
    { name: 'Class 2', nameBn: 'দ্বিতীয় শ্রেণি', levelOrder: 5, category: 'kindergarten', hasGroups: false },
    { name: 'Class 3', nameBn: 'তৃতীয় শ্রেণি', levelOrder: 6, category: 'kindergarten', hasGroups: false },
    { name: 'Class 4', nameBn: 'চতুর্থ শ্রেণি', levelOrder: 7, category: 'kindergarten', hasGroups: false },
    { name: 'Class 5', nameBn: 'পঞ্চম শ্রেণি', levelOrder: 8, category: 'kindergarten', hasGroups: false },
  ];

  const hsClasses = [
    { name: 'Class 6', nameBn: 'ষষ্ঠ শ্রেণি', levelOrder: 9, category: 'high_school', hasGroups: false },
    { name: 'Class 7', nameBn: 'সপ্তম শ্রেণি', levelOrder: 10, category: 'high_school', hasGroups: false },
    { name: 'Class 8', nameBn: 'অষ্টম শ্রেণি', levelOrder: 11, category: 'high_school', hasGroups: false },
    { name: 'Class 9', nameBn: 'নবম শ্রেণি', levelOrder: 12, category: 'high_school', hasGroups: true },
    { name: 'Class 10', nameBn: 'দশম শ্রেণি', levelOrder: 13, category: 'high_school', hasGroups: true },
  ];

  const classTemplates =
    schoolType === 'kindergarten'
      ? kgClasses
      : schoolType === 'high_school'
        ? hsClasses
        : [...kgClasses, ...hsClasses];

  const insertedClasses = await db
    .insert(classes)
    .values(classTemplates.map((c) => ({ ...c, schoolId })))
    .returning();

  // Create default Section A for each class
  const insertedSections = await db
    .insert(sections)
    .values(
      insertedClasses.map((c, idx) => ({
        schoolId,
        classId: c.id,
        shiftId: c.category === 'kindergarten' ? morningShift.id : dayShift.id,
        name: 'A',
        capacity: 40,
        roomNumber: `${101 + idx}`,
      })),
    )
    .returning();

  // Create default Fee Types
  const insertedFeeTypes = await db
    .insert(feeTypes)
    .values([
      { schoolId, name: 'Monthly Tuition Fee', nameBn: 'মাসিক বেতন', category: 'tuition', defaultAmount: 1800, isRecurring: true },
      { schoolId, name: 'Admission Fee', nameBn: 'ভর্তি ফি', category: 'admission', defaultAmount: 5000, isRecurring: false },
      { schoolId, name: 'Examination Fee', nameBn: 'পরীক্ষার ফি', category: 'exam', defaultAmount: 600, isRecurring: false },
      { schoolId, name: 'Session Fee', nameBn: 'সেশন ফি', category: 'session', defaultAmount: 2500, isRecurring: false },
      { schoolId, name: 'Transport Fee', nameBn: 'পরিবহন ফি', category: 'transport', defaultAmount: 1200, isRecurring: true },
    ])
    .returning();

  // Seed default Principal staff record
  const [principalStaff] = await db
    .insert(staff)
    .values({
      schoolId,
      userId: ownerUserId,
      staffCode: 'STF-001',
      nameEn: ownerName,
      nameBn: ownerName,
      roleType: 'teacher',
      designation: 'Principal / Head Teacher',
      joiningDate: '2026-01-01',
      email: ownerEmail,
      phone: '01700000000',
      baseSalary: 45000,
      status: 'active',
    })
    .returning();

  return {
    session,
    morningShift,
    dayShift,
    scale,
    insertedClasses,
    insertedSections,
    insertedFeeTypes,
    principalStaff,
  };
}

export async function provisionSampleBangladeshSchools(ownerUserId: number, ownerEmail: string, ownerName: string) {
  await ensureSubscriptionPlansSeeded();
  const plans = await db.select().from(subscriptionPlans);
  const standardPlan = plans.find((p) => p.code === 'standard') ?? plans[0];
  const premiumPlan = plans.find((p) => p.code === 'premium') ?? plans[0];

  const todayStr = new Date().toISOString().slice(0, 10);

  // 1. Kindergarten School: Shishu Bitan Kindergarten, Dhanmondi, Dhaka
  const [kgSchool] = await db
    .insert(schools)
    .values({
      code: `KG-DHK-${Math.floor(100 + Math.random() * 899)}`,
      name: 'Shishu Bitan Kindergarten',
      nameBn: 'শিশু বিতান কিন্ডারগার্টেন',
      schoolType: 'kindergarten',
      eiin: '108412',
      address: 'House 24, Road 9/A, Dhanmondi, Dhaka-1209',
      phone: '01711-223344',
      email: 'info@shishubitan.edu.bd',
      status: 'active',
      subscriptionPlanId: standardPlan?.id,
      subscriptionStatus: 'active',
      studentLimit: 500,
    })
    .returning();

  if (standardPlan) {
    await db.insert(subscriptions).values({
      schoolId: kgSchool.id,
      planId: standardPlan.id,
      status: 'active',
      startDate: '2026-01-01',
      endDate: '2026-12-31',
      amountBdt: standardPlan.priceBdt,
      paymentStatus: 'paid',
      paymentReference: 'BKASH-SUB-9021',
    });
  }

  const kgScaffold = await scaffoldSchoolDefaults({
    schoolId: kgSchool.id,
    schoolType: 'kindergarten',
    ownerEmail,
    ownerUserId,
    ownerName,
  });

  // Add KG teachers & students
  const [kgTeacher] = await db
    .insert(staff)
    .values([
      {
        schoolId: kgSchool.id,
        staffCode: 'KG-T01',
        nameEn: 'Tasnim Akter',
        nameBn: 'তাসনিম আক্তার',
        roleType: 'teacher',
        designation: 'Senior Kindergarten Teacher',
        joiningDate: '2024-02-01',
        phone: '01812-334455',
        email: 'tasnim@shishubitan.edu.bd',
        baseSalary: 22000,
      },
    ])
    .returning();

  const playClass = kgScaffold.insertedClasses.find((c) => c.name === 'Play Group')!;
  const kgClass = kgScaffold.insertedClasses.find((c) => c.name === 'KG')!;
  const class1 = kgScaffold.insertedClasses.find((c) => c.name === 'Class 1')!;
  const playSection = kgScaffold.insertedSections.find((s) => s.classId === playClass.id)!;
  const kgSection = kgScaffold.insertedSections.find((s) => s.classId === kgClass.id)!;
  const c1Section = kgScaffold.insertedSections.find((s) => s.classId === class1.id)!;

  await db.insert(subjects).values([
    { schoolId: kgSchool.id, classId: kgClass.id, name: 'Bangla', nameBn: 'বাংলা', code: 'KG101', groupName: 'general', subjectType: 'compulsory', fullMarks: 100, passMarks: 33 },
    { schoolId: kgSchool.id, classId: kgClass.id, name: 'English', nameBn: 'ইংরেজি', code: 'KG102', groupName: 'general', subjectType: 'compulsory', fullMarks: 100, passMarks: 33 },
    { schoolId: kgSchool.id, classId: kgClass.id, name: 'Mathematics', nameBn: 'গণিত', code: 'KG103', groupName: 'general', subjectType: 'compulsory', fullMarks: 100, passMarks: 33 },
  ]);

  const kgStudentsData = [
    { code: 'KG-2026-001', nameEn: 'Aayan Rahman', nameBn: 'আয়ান রহমান', dob: '2021-04-12', gender: 'male', bloodGroup: 'O+', fatherName: 'Mahmudur Rahman', motherName: 'Nusrat Jahan', phone: '01715-100200', cls: playClass, sec: playSection, roll: 1 },
    { code: 'KG-2026-002', nameEn: 'Zara Tabassum', nameBn: 'জারা তাবাসসুম', dob: '2020-08-21', gender: 'female', bloodGroup: 'A+', fatherName: 'Kamrul Hasan', motherName: 'Farhana Yasmin', phone: '01715-300400', cls: kgClass, sec: kgSection, roll: 1 },
    { code: 'KG-2026-003', nameEn: 'Rayan Ahmed', nameBn: 'রায়ান আহমেদ', dob: '2019-11-03', gender: 'male', bloodGroup: 'B+', fatherName: 'Tanvir Ahmed', motherName: 'Sadia Afrin', phone: '01911-556677', cls: class1, sec: c1Section, roll: 1 },
  ];

  for (const s of kgStudentsData) {
    const [stu] = await db
      .insert(students)
      .values({
        schoolId: kgSchool.id,
        studentCode: s.code,
        nameEn: s.nameEn,
        nameBn: s.nameBn,
        dob: s.dob,
        gender: s.gender,
        bloodGroup: s.bloodGroup,
        presentAddress: 'Dhanmondi, Dhaka',
        permanentAddress: 'Dhanmondi, Dhaka',
        fatherName: s.fatherName,
        motherName: s.motherName,
        emergencyContact: s.phone,
        guardianConsent: true,
        status: 'active',
      })
      .returning();

    const [grd] = await db
      .insert(guardians)
      .values({
        schoolId: kgSchool.id,
        nameEn: s.fatherName,
        phone: s.phone,
        email: ownerEmail,
        address: 'Dhanmondi, Dhaka',
      })
      .returning();

    await db.insert(studentGuardians).values({
      schoolId: kgSchool.id,
      studentId: stu.id,
      guardianId: grd.id,
      relationship: 'Father',
      isPrimary: true,
      isEmergency: true,
    });

    await db.insert(enrollments).values({
      schoolId: kgSchool.id,
      studentId: stu.id,
      sessionId: kgScaffold.session.id,
      classId: s.cls.id,
      sectionId: s.sec.id,
      shiftId: kgScaffold.morningShift.id,
      rollNumber: s.roll,
      status: 'active',
    });

    await db.insert(authorizedPickups).values({
      schoolId: kgSchool.id,
      studentId: stu.id,
      name: s.motherName,
      relationship: 'Mother',
      phone: s.phone,
      nidLast4: '4821',
      isAuthorized: true,
    });

    await db.insert(dailyDiaries).values({
      schoolId: kgSchool.id,
      studentId: stu.id,
      classId: s.cls.id,
      diaryDate: todayStr,
      activities: 'Bangla alphabet storytelling & watercolor painting.',
      mealNotes: 'Finished tiffin fruit bowl and milk.',
      napNotes: 'Rested 35 mins calmly.',
      teacherComments: 'Participated actively in group rhyme singing.',
      createdByUserId: ownerUserId,
    });

    await db.insert(attendance).values({
      schoolId: kgSchool.id,
      sessionId: kgScaffold.session.id,
      classId: s.cls.id,
      sectionId: s.sec.id,
      studentId: stu.id,
      date: todayStr,
      period: 'daily',
      status: 'present',
      markedByUserId: ownerUserId,
    });
  }

  await db.insert(notices).values({
    schoolId: kgSchool.id,
    title: 'Winter Uniform & Parent-Teacher Meeting',
    titleBn: 'শীতকালীন পোশাক ও অভিভাবক সভা',
    body: 'Parents are requested to attend the Saturday morning consultation at 10:00 AM.',
    bodyBn: 'আগামী শনিবার সকাল ১০:০০ টায় অভিভাবক সভায় উপস্থিত থাকার জন্য অনুরোধ করা হলো।',
    category: 'general',
    targetRole: 'all',
    publishedByUserId: ownerUserId,
  });

  // 2. High School: Uttara Ideal High School, Dhaka
  const [hsSchool] = await db
    .insert(schools)
    .values({
      code: `HS-UTR-${Math.floor(100 + Math.random() * 899)}`,
      name: 'Uttara Ideal High School',
      nameBn: 'উত্তরা আইডিয়াল হাই স্কুল',
      schoolType: 'high_school',
      eiin: '108995',
      address: 'Sector 7, Road 14, Uttara, Dhaka-1230',
      phone: '01722-889900',
      email: 'office@uttaraideal.edu.bd',
      status: 'active',
      subscriptionPlanId: premiumPlan?.id,
      subscriptionStatus: 'active',
      studentLimit: 2500,
    })
    .returning();

  if (premiumPlan) {
    await db.insert(subscriptions).values({
      schoolId: hsSchool.id,
      planId: premiumPlan.id,
      status: 'active',
      startDate: '2026-01-01',
      endDate: '2026-12-31',
      amountBdt: premiumPlan.priceBdt,
      paymentStatus: 'paid',
      paymentReference: 'BKASH-PRM-7741',
    });
  }

  const hsScaffold = await scaffoldSchoolDefaults({
    schoolId: hsSchool.id,
    schoolType: 'high_school',
    ownerEmail,
    ownerUserId,
    ownerName,
  });

  const [hsTeacher1, hsTeacher2] = await db
    .insert(staff)
    .values([
      {
        schoolId: hsSchool.id,
        staffCode: 'HS-T01',
        nameEn: 'Md. Rafiqul Islam',
        nameBn: 'মোঃ রফিকুল ইসলাম',
        roleType: 'teacher',
        designation: 'Senior Physics & Mathematics Teacher',
        joiningDate: '2020-01-15',
        phone: '01733-445566',
        email: 'rafiq@uttaraideal.edu.bd',
        baseSalary: 32000,
      },
      {
        schoolId: hsSchool.id,
        staffCode: 'HS-A01',
        nameEn: 'Shamima Nasrin',
        nameBn: 'শামীমা নাসরিন',
        roleType: 'employee',
        designation: 'Senior Accounts Officer',
        joiningDate: '2021-03-01',
        phone: '01744-556677',
        email: 'accounts@uttaraideal.edu.bd',
        baseSalary: 28000,
      },
    ])
    .returning();

  const class9 = hsScaffold.insertedClasses.find((c) => c.name === 'Class 9')!;
  const class10 = hsScaffold.insertedClasses.find((c) => c.name === 'Class 10')!;
  const class9Sec = hsScaffold.insertedSections.find((s) => s.classId === class9.id)!;
  const class10Sec = hsScaffold.insertedSections.find((s) => s.classId === class10.id)!;

  // NCTB Class 9 Science Subjects including 4th Subject (Higher Mathematics)
  const hsSubjects = await db
    .insert(subjects)
    .values([
      { schoolId: hsSchool.id, classId: class9.id, name: 'Bangla 1st Paper', nameBn: 'বাংলা প্রথম পত্র', code: '101', groupName: 'general', subjectType: 'compulsory', fullMarks: 100, passMarks: 33 },
      { schoolId: hsSchool.id, classId: class9.id, name: 'English 1st Paper', nameBn: 'ইংরেজি প্রথম পত্র', code: '107', groupName: 'general', subjectType: 'compulsory', fullMarks: 100, passMarks: 33 },
      { schoolId: hsSchool.id, classId: class9.id, name: 'General Mathematics', nameBn: 'সাধারণ গণিত', code: '109', groupName: 'general', subjectType: 'compulsory', fullMarks: 100, passMarks: 33 },
      { schoolId: hsSchool.id, classId: class9.id, name: 'Physics', nameBn: 'পদার্থবিজ্ঞান', code: '136', groupName: 'science', subjectType: 'compulsory', fullMarks: 100, passMarks: 33 },
      { schoolId: hsSchool.id, classId: class9.id, name: 'Chemistry', nameBn: 'রসায়ন', code: '137', groupName: 'science', subjectType: 'compulsory', fullMarks: 100, passMarks: 33 },
      { schoolId: hsSchool.id, classId: class9.id, name: 'Higher Mathematics', nameBn: 'উচ্চতর গণিত', code: '126', groupName: 'science', subjectType: 'fourth', fullMarks: 100, passMarks: 33 },
    ])
    .returning();

  await db.insert(teacherAssignments).values(
    hsSubjects.map((sub) => ({
      schoolId: hsSchool.id,
      staffId: hsTeacher1.id,
      sessionId: hsScaffold.session.id,
      classId: class9.id,
      sectionId: class9Sec.id,
      subjectId: sub.id,
    })),
  );

  // Enroll 4 High School students
  const hsStudentSeed = [
    { code: 'HS-2026-0901', nameEn: 'Farhan Sadik', nameBn: 'ফারহান সাদিক', dob: '2011-03-14', gender: 'male', bloodGroup: 'A+', fatherName: 'Anwar Hossain', motherName: 'Rehana Begum', phone: '01755-112233', cls: class9, sec: class9Sec, roll: 1, group: 'science' },
    { code: 'HS-2026-0902', nameEn: 'Nafisa Chowdhury', nameBn: 'নাফিসা চৌধুরী', dob: '2011-06-25', gender: 'female', bloodGroup: 'B+', fatherName: 'Tariqul Chowdhury', motherName: 'Mehnaz Karim', phone: '01855-445566', cls: class9, sec: class9Sec, roll: 2, group: 'science' },
    { code: 'HS-2026-0903', nameEn: 'Mehedi Hasan', nameBn: 'মেহেদী হাসান', dob: '2011-01-19', gender: 'male', bloodGroup: 'O+', fatherName: 'Zahirul Islam', motherName: 'Rokeya Khatun', phone: '01955-778899', cls: class9, sec: class9Sec, roll: 3, group: 'science' },
    { code: 'HS-2026-1001', nameEn: 'Maliha Tabassum', nameBn: 'মালিহা তাবাসসুম', dob: '2010-09-08', gender: 'female', bloodGroup: 'AB+', fatherName: 'Shafiqul Alam', motherName: 'Sharmin Sultana', phone: '01655-990011', cls: class10, sec: class10Sec, roll: 1, group: 'science' },
  ];

  const createdHsStudents: { id: number; roll: number; classId: number }[] = [];
  const tuitionFee = hsScaffold.insertedFeeTypes.find((f) => f.category === 'tuition')!;

  for (const s of hsStudentSeed) {
    const [stu] = await db
      .insert(students)
      .values({
        schoolId: hsSchool.id,
        studentCode: s.code,
        nameEn: s.nameEn,
        nameBn: s.nameBn,
        dob: s.dob,
        gender: s.gender,
        bloodGroup: s.bloodGroup,
        presentAddress: 'Uttara Sector 7, Dhaka',
        permanentAddress: 'Comilla Sadar',
        fatherName: s.fatherName,
        motherName: s.motherName,
        emergencyContact: s.phone,
        guardianConsent: true,
        status: 'active',
      })
      .returning();

    createdHsStudents.push({ id: stu.id, roll: s.roll, classId: s.cls.id });

    await db.insert(enrollments).values({
      schoolId: hsSchool.id,
      studentId: stu.id,
      sessionId: hsScaffold.session.id,
      classId: s.cls.id,
      sectionId: s.sec.id,
      shiftId: hsScaffold.dayShift.id,
      academicGroup: s.group,
      rollNumber: s.roll,
      status: 'active',
    });

    await db.insert(attendance).values({
      schoolId: hsSchool.id,
      sessionId: hsScaffold.session.id,
      classId: s.cls.id,
      sectionId: s.sec.id,
      studentId: stu.id,
      date: todayStr,
      period: 'daily',
      status: s.roll === 3 ? 'absent' : 'present',
      markedByUserId: ownerUserId,
    });

    // Generate December invoice + sample verified/pending payments
    const [inv] = await db
      .insert(invoices)
      .values({
        schoolId: hsSchool.id,
        invoiceNumber: `INV-${s.code}`,
        studentId: stu.id,
        sessionId: hsScaffold.session.id,
        monthLabel: 'December 2026',
        dueDate: '2026-12-15',
        subtotal: 2400,
        discountAmount: 0,
        waiverAmount: 0,
        lateFine: 0,
        totalAmount: 2400,
        paidAmount: s.roll <= 2 ? 2400 : 0,
        status: s.roll <= 2 ? 'paid' : 'unpaid',
      })
      .returning();

    await db.insert(invoiceItems).values([
      { schoolId: hsSchool.id, invoiceId: inv.id, feeTypeId: tuitionFee.id, description: 'Monthly Tuition Fee', amount: 1800 },
      { schoolId: hsSchool.id, invoiceId: inv.id, description: 'Science Lab & Exam Fee', amount: 600 },
    ]);

    if (s.roll <= 2) {
      await db.insert(payments).values({
        schoolId: hsSchool.id,
        invoiceId: inv.id,
        studentId: stu.id,
        receiptNumber: `RCP-${s.code}`,
        amount: 2400,
        method: s.roll === 1 ? 'bkash_manual' : 'cash',
        transactionRef: s.roll === 1 ? 'BK9X821M44' : '',
        verificationStatus: 'verified',
        collectedByUserId: ownerUserId,
        verifiedByUserId: ownerUserId,
      });
    }
  }

  // Seed Half-Yearly Examination & Marks for Class 9 with 4th subject bonus demonstration
  const [hsExam] = await db
    .insert(examinations)
    .values({
      schoolId: hsSchool.id,
      sessionId: hsScaffold.session.id,
      name: 'Annual Examination 2026',
      nameBn: 'বার্ষিক পরীক্ষা ২০২৬',
      examType: 'annual',
      startDate: '2026-11-20',
      endDate: '2026-12-05',
      gradingScaleId: hsScaffold.scale.id,
      isApproved: true,
      isPublished: true,
      isLocked: false,
      approvedByUserId: ownerUserId,
    })
    .returning();

  await db.insert(examinationSubjects).values(
    hsSubjects.map((sub, i) => ({
      schoolId: hsSchool.id,
      examinationId: hsExam.id,
      classId: class9.id,
      subjectId: sub.id,
      fullMarks: 100,
      passMarks: 33,
      writtenFull: 70,
      mcqFull: 30,
      practicalFull: 0,
      examDate: `2026-11-${20 + i}`,
      startTime: '10:00',
      roomNumber: '204',
    })),
  );

  // Enter marks for Class 9 students
  const c9Students = createdHsStudents.filter((s) => s.classId === class9.id);
  const scoreMatrix: Record<number, number[]> = {
    1: [84, 81, 88, 76, 78, 91], // Farhan: gets 4th subject bonus -> 5.00 A+
    2: [75, 74, 72, 68, 71, 82], // Nafisa: gets 4th subject A+ (5.00 -> +3.00 bonus!)
    3: [58, 52, 61, 48, 55, 65], // Mehedi
  };

  for (const stu of c9Students) {
    const scores = scoreMatrix[stu.roll] ?? [60, 60, 60, 60, 60, 60];
    for (let idx = 0; idx < hsSubjects.length; idx++) {
      const sub = hsSubjects[idx];
      const total = scores[idx] ?? 65;
      const written = Math.round(total * 0.7);
      const mcq = total - written;
      const graded = computeSubjectGrade(total, 100, 33, DEFAULT_NCTB_GRADING_RULES);

      await db.insert(marks).values({
        schoolId: hsSchool.id,
        examinationId: hsExam.id,
        studentId: stu.id,
        subjectId: sub.id,
        writtenMarks: String(written),
        mcqMarks: String(mcq),
        practicalMarks: '0',
        totalMarks: String(total),
        letterGrade: graded.letterGrade,
        gpa: graded.gpa.toFixed(2),
        isFourthSubject: sub.subjectType === 'fourth',
        enteredByUserId: ownerUserId,
      });
    }
  }

  // Seed Class 9 Routine
  await db.insert(routines).values([
    { schoolId: hsSchool.id, sessionId: hsScaffold.session.id, classId: class9.id, sectionId: class9Sec.id, dayOfWeek: 'Sunday', periodNumber: 1, startTime: '08:30', endTime: '09:15', subjectId: hsSubjects[0].id, teacherStaffId: hsTeacher1.id, roomNumber: '301', isBreak: false },
    { schoolId: hsSchool.id, sessionId: hsScaffold.session.id, classId: class9.id, sectionId: class9Sec.id, dayOfWeek: 'Sunday', periodNumber: 2, startTime: '09:15', endTime: '10:00', subjectId: hsSubjects[2].id, teacherStaffId: hsTeacher1.id, roomNumber: '301', isBreak: false },
    { schoolId: hsSchool.id, sessionId: hsScaffold.session.id, classId: class9.id, sectionId: class9Sec.id, dayOfWeek: 'Sunday', periodNumber: 3, startTime: '10:00', endTime: '10:30', roomNumber: 'Courtyard', isBreak: true },
    { schoolId: hsSchool.id, sessionId: hsScaffold.session.id, classId: class9.id, sectionId: class9Sec.id, dayOfWeek: 'Sunday', periodNumber: 4, startTime: '10:30', endTime: '11:15', subjectId: hsSubjects[3].id, teacherStaffId: hsTeacher1.id, roomNumber: '301', isBreak: false },
  ]);

  await db.insert(homework).values({
    schoolId: hsSchool.id,
    classId: class9.id,
    sectionId: class9Sec.id,
    subjectId: hsSubjects[3].id,
    teacherUserId: ownerUserId,
    title: 'Chapter 4: Work, Power & Energy Problem Set',
    description: 'Solve exercises 1 to 10 from the NCTB Physics textbook and show vector diagrams.',
    deadline: '2026-12-20',
  });

  await db.insert(expenses).values([
    { schoolId: hsSchool.id, title: 'DESCO Electricity Bill (Nov)', category: 'utilities', amount: 14500, expenseDate: '2026-12-02', recordedByUserId: ownerUserId },
    { schoolId: hsSchool.id, title: 'Science Lab Apparatus & Chemicals', category: 'stationery', amount: 8200, expenseDate: '2026-12-05', recordedByUserId: ownerUserId },
  ]);

  await db.insert(payrollRecords).values([
    { schoolId: hsSchool.id, staffId: hsTeacher1.id, monthLabel: 'December 2026', baseSalary: 32000, bonus: 2000, deduction: 0, netSalary: 34000, paymentStatus: 'paid', paidAt: '2026-12-05' },
    { schoolId: hsSchool.id, staffId: hsTeacher2.id, monthLabel: 'December 2026', baseSalary: 28000, bonus: 0, deduction: 0, netSalary: 28000, paymentStatus: 'pending', paidAt: '' },
  ]);

  await db.insert(notices).values({
    schoolId: hsSchool.id,
    title: 'Annual Examination Results Published',
    titleBn: 'বার্ষিক পরীক্ষার ফলাফল প্রকাশিত হয়েছে',
    body: 'Class 9 Annual Examination tabulation sheet and mark sheets are now live in the Student & Guardian portals.',
    bodyBn: 'নবম শ্রেণির বার্ষিক পরীক্ষার ফলাফল ও মার্কশিট শিক্ষার্থী এবং অভিভাবক পোর্টালে প্রকাশিত হয়েছে।',
    category: 'exam',
    targetRole: 'all',
    publishedByUserId: ownerUserId,
  });

  // Also seed KG assessment record
  const [kgExam] = await db
    .insert(examinations)
    .values({
      schoolId: kgSchool.id,
      sessionId: kgScaffold.session.id,
      name: 'Term 2 Skill Evaluation 2026',
      nameBn: 'দ্বিতীয় সাময়িক দক্ষতা মূল্যায়ন ২০২৬',
      examType: 'assessment',
      startDate: '2026-12-01',
      endDate: '2026-12-10',
      gradingScaleId: kgScaffold.scale.id,
      isApproved: true,
      isPublished: true,
      approvedByUserId: ownerUserId,
    })
    .returning();

  const kgStuRows = await db.select().from(students).where(eq(students.schoolId, kgSchool.id));
  for (const stu of kgStuRows) {
    await db.insert(kindergartenAssessments).values({
      schoolId: kgSchool.id,
      examinationId: kgExam.id,
      studentId: stu.id,
      languageSkill: 'Excellent',
      numbersSkill: 'Good',
      behaviourSkill: 'Excellent',
      motorSkill: 'Good',
      creativitySkill: 'Excellent',
      teacherComment: 'Cheerful learner with strong Bangla & English vocabulary.',
    });
  }

  return { kgSchool, hsSchool, kgTeacher };
}
