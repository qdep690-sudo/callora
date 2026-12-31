import { PrismaClient, RoleName, InfluencerApprovalStatus, WalletTransactionType, TransactionDirection, PaymentStatus, CallStatus, PayoutStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Seeding Callora database...');

  // 1. Roles
  const roleMap: Record<RoleName, string> = {} as Record<RoleName, string>;
  for (const name of [RoleName.USER, RoleName.INFLUENCER, RoleName.ADMIN]) {
    const role = await prisma.role.upsert({
      where: { name },
      update: {},
      create: {
        name,
        description: `${name} role`,
      },
    });
    roleMap[name] = role.id;
  }

  // 2. Admin Settings
  const defaultSettings = [
    { key: 'default_platform_commission_pct', value: 30, description: 'Default platform commission percentage on billable call coins' },
    { key: 'min_call_rate_coins', value: 5, description: 'Minimum allowed calling rate in coins per minute' },
    { key: 'max_call_rate_coins', value: 500, description: 'Maximum allowed calling rate in coins per minute' },
    { key: 'coin_accounting_value_inr', value: 0.8, description: 'Base accounting value per coin in INR for influencer payouts' },
    { key: 'billing_interval_seconds', value: 60, description: 'Server-side billing interval in seconds' },
    { key: 'billing_rounding_mode', value: 'ceil_interval', description: 'Billing rounding rule: ceil_interval | prorated' },
    { key: 'referral_bonus_referrer', value: 50, description: 'Bonus coins awarded to referrer on qualifying first recharge' },
    { key: 'referral_bonus_referee', value: 25, description: 'Bonus coins awarded to referred user on qualifying first recharge' },
    { key: 'min_payout_coins', value: 200, description: 'Minimum coins required to request a payout' },
    { key: 'tds_percentage', value: 10, description: 'TDS withholding percentage on influencer payouts' },
  ];

  for (const setting of defaultSettings) {
    await prisma.adminSetting.upsert({
      where: { key: setting.key },
      update: {},
      create: setting,
    });
  }

  // 3. Categories (all 12 required)
  const categoriesData = [
    { name: 'Entertainment', slug: 'entertainment', icon: 'Film', description: 'Actors, hosts, creators & pop culture icons', sortOrder: 1 },
    { name: 'Lifestyle', slug: 'lifestyle', icon: 'Sparkles', description: 'Daily inspiration, wellness & modern living', sortOrder: 2 },
    { name: 'Fitness', slug: 'fitness', icon: 'Dumbbell', description: 'Personal trainers, athletes & nutrition coaches', sortOrder: 3 },
    { name: 'Gaming', slug: 'gaming', icon: 'Gamepad2', description: 'Esports pros, streamers & game analysts', sortOrder: 4 },
    { name: 'Education', slug: 'education', icon: 'GraduationCap', description: 'Mentors, tutors & exam strategists', sortOrder: 5 },
    { name: 'Music', slug: 'music', icon: 'Music', description: 'Singers, producers & vocal coaches', sortOrder: 6 },
    { name: 'Motivation', slug: 'motivation', icon: 'Flame', description: 'Speakers, mindset coaches & guides', sortOrder: 7 },
    { name: 'Beauty & Fashion', slug: 'beauty-fashion', icon: 'Shirt', description: 'Stylists, makeup artists & fashion directors', sortOrder: 8 },
    { name: 'Business', slug: 'business', icon: 'Briefcase', description: 'Founders, investors & startup advisors', sortOrder: 9 },
    { name: 'Technology', slug: 'technology', icon: 'Cpu', description: 'Engineers, AI builders & tech reviewers', sortOrder: 10 },
    { name: 'Travel', slug: 'travel', icon: 'Compass', description: 'Explorers, filmmakers & itinerary curators', sortOrder: 11 },
    { name: 'Comedy', slug: 'comedy', icon: 'Laugh', description: 'Stand-up comics & improv entertainers', sortOrder: 12 },
  ];

  const categoryMap: Record<string, string> = {};
  for (const cat of categoriesData) {
    const created = await prisma.category.upsert({
      where: { slug: cat.slug },
      update: { name: cat.name, icon: cat.icon, description: cat.description, sortOrder: cat.sortOrder },
      create: cat,
    });
    categoryMap[cat.slug] = created.id;
  }

  // 4. Recharge Packages (exact prompt table)
  const packagesData = [
    { name: 'Starter', description: 'Try your first live 1-to-1 creator call', priceInr: 99, baseCoins: 100, bonusCoins: 0, promoTag: null, isPopular: false, sortOrder: 1 },
    { name: 'Basic', description: 'Great for quick catch-ups & Q&A', priceInr: 199, baseCoins: 200, bonusCoins: 20, promoTag: '+20 Bonus', isPopular: false, sortOrder: 2 },
    { name: 'Popular', description: 'Best value for regular creator calls', priceInr: 499, baseCoins: 500, bonusCoins: 100, promoTag: 'Most Popular', isPopular: true, sortOrder: 3 },
    { name: 'Premium', description: 'Extended mentoring & deep conversations', priceInr: 999, baseCoins: 1000, bonusCoins: 300, promoTag: '+30% Bonus', isPopular: false, sortOrder: 4 },
    { name: 'VIP', description: 'Power pack for VIP creator access', priceInr: 1999, baseCoins: 2000, bonusCoins: 800, promoTag: 'Best Value', isPopular: false, sortOrder: 5 },
  ];

  const existingPkgCount = await prisma.rechargePackage.count();
  if (existingPkgCount === 0) {
    await prisma.rechargePackage.createMany({ data: packagesData });
  }
  const starterPkg = await prisma.rechargePackage.findFirst({ where: { name: 'Popular' } });

  const adminPass = await bcrypt.hash('Admin@1234', 10);
  const demoPass = await bcrypt.hash('Demo@1234', 10);

  // 5. Super Admin Account
  const adminUser = await prisma.user.upsert({
    where: { email: 'admin@callora.app' },
    update: {},
    create: {
      email: 'admin@callora.app',
      phone: '+919999900001',
      passwordHash: adminPass,
      emailVerified: true,
      phoneVerified: true,
      roleId: roleMap[RoleName.ADMIN],
      referralCode: 'CALLORAADMIN',
      profile: {
        create: {
          fullName: 'Vikram Mehta',
          displayName: 'Super Admin',
          bio: 'Platform Administrator at Callora',
          city: 'Bengaluru',
          country: 'India',
          language: 'English',
        },
      },
      wallet: { create: { balanceCoins: 0 } },
    },
  });

  // 6. Demo Regular User Accounts
  const demoUser = await prisma.user.upsert({
    where: { email: 'arjun@callora.app' },
    update: {},
    create: {
      email: 'arjun@callora.app',
      phone: '+919876543210',
      passwordHash: demoPass,
      emailVerified: true,
      phoneVerified: true,
      roleId: roleMap[RoleName.USER],
      referralCode: 'ARJUN50',
      profile: {
        create: {
          fullName: 'Arjun Sharma',
          displayName: 'Arjun',
          avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&h=400&fit=crop&crop=faces',
          bio: 'Tech enthusiast & creator fan',
          city: 'Mumbai',
          country: 'India',
          language: 'English',
        },
      },
      wallet: {
        create: {
          balanceCoins: 600,
          totalCoinsPurchased: 500,
          totalBonusCoins: 100,
          totalCoinsSpent: 0,
        },
      },
    },
    include: { wallet: true },
  });

  const demoUser2 = await prisma.user.upsert({
    where: { email: 'neha@callora.app' },
    update: {},
    create: {
      email: 'neha@callora.app',
      phone: '+919876543211',
      passwordHash: demoPass,
      emailVerified: true,
      phoneVerified: true,
      roleId: roleMap[RoleName.USER],
      referralCode: 'NEHA50',
      profile: {
        create: {
          fullName: 'Neha Verma',
          displayName: 'Neha',
          avatarUrl: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=400&h=400&fit=crop&crop=faces',
          bio: 'Fitness & design lover',
          city: 'Delhi',
          country: 'India',
          language: 'Hindi',
        },
      },
      wallet: {
        create: {
          balanceCoins: 350,
          totalCoinsPurchased: 300,
          totalBonusCoins: 50,
          totalCoinsSpent: 0,
        },
      },
    },
  });

  // Record initial wallet transaction for demoUser if missing
  if (demoUser.wallet && starterPkg) {
    const existingOrder = await prisma.paymentOrder.findUnique({ where: { idempotencyKey: 'seed-order-arjun-1' } });
    if (!existingOrder) {
      const order = await prisma.paymentOrder.create({
        data: {
          userId: demoUser.id,
          packageId: starterPkg.id,
          provider: 'razorpay',
          providerOrderId: 'order_seed_arjun_001',
          receiptNumber: 'RCP-SEED-0001',
          idempotencyKey: 'seed-order-arjun-1',
          amountInr: 499,
          taxInr: 76.12,
          gatewayFeeInr: 11.78,
          netCashInr: 411.1,
          baseCoins: 500,
          bonusCoins: 100,
          totalCoins: 600,
          status: PaymentStatus.SUCCESS,
          isSimulated: true,
          creditedAt: new Date(Date.now() - 86400000 * 3),
        },
      });
      await prisma.paymentTransaction.create({
        data: {
          orderId: order.id,
          providerPaymentId: 'pay_seed_arjun_001',
          signatureValid: true,
          method: 'upi',
          status: PaymentStatus.SUCCESS,
          amountInr: 499,
        },
      });
      await prisma.walletTransaction.create({
        data: {
          walletId: demoUser.wallet.id,
          type: WalletTransactionType.RECHARGE,
          direction: TransactionDirection.CREDIT,
          amountCoins: 600,
          balanceBefore: 0,
          balanceAfter: 600,
          idempotencyKey: 'seed-wtx-arjun-1',
          referenceType: 'PAYMENT_ORDER',
          referenceId: order.id,
          description: 'Popular Recharge Package (500 + 100 bonus coins)',
        },
      });
    }
  }

  // 7. Influencers (independent rates: 10, 15, 20, 25, 35, 50, 60, 75, 100, etc.)
  const influencersSeed = [
    {
      email: 'rahul@callora.app',
      phone: '+919111100001',
      username: 'rahulbuilds',
      stageName: 'Rahul Nair',
      tagline: 'Startup Founder & Tech Advisor',
      bio: 'Built two SaaS products to $1M+ ARR. Jump on a live call for product feedback, fundraising prep, or engineering career strategy.',
      description: 'Helping early-stage founders and senior engineers cut through noise with actionable, candid 1-to-1 advice.',
      avatarUrl: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=500&h=500&fit=crop&crop=faces',
      coverUrl: 'https://images.unsplash.com/photo-1519389950473-47ba0277781c?w=1200&h=400&fit=crop',
      languages: ['English', 'Hindi', 'Malayalam'],
      categories: ['technology', 'business'],
      coinsPerMinute: 25,
      isOnline: true,
      isFeatured: true,
      isTrending: true,
      isVerified: true,
      rating: 4.9,
      totalCalls: 412,
      totalReviews: 128,
      popularityScore: 980,
      city: 'Bengaluru',
      status: InfluencerApprovalStatus.APPROVED,
    },
    {
      email: 'ananya@callora.app',
      phone: '+919111100002',
      username: 'ananyafit',
      stageName: 'Ananya Kapoor',
      tagline: 'Certified Strength & Nutrition Coach',
      bio: 'Transform your physique without crash diets. Book a live form check, customized meal review, or workout split walkthrough.',
      description: 'NSCA-certified coach with 8+ years training actors, founders, and everyday athletes.',
      avatarUrl: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=500&h=500&fit=crop&crop=faces',
      coverUrl: 'https://images.unsplash.com/photo-1534438327276-14e5300c3a48?w=1200&h=400&fit=crop',
      languages: ['English', 'Hindi'],
      categories: ['fitness', 'lifestyle'],
      coinsPerMinute: 15,
      isOnline: true,
      isFeatured: true,
      isTrending: true,
      isVerified: true,
      rating: 4.85,
      totalCalls: 530,
      totalReviews: 204,
      popularityScore: 940,
      city: 'Mumbai',
      status: InfluencerApprovalStatus.APPROVED,
    },
    {
      email: 'kabir@callora.app',
      phone: '+919111100003',
      username: 'kabirgaming',
      stageName: 'Kabir Malhotra',
      tagline: 'Pro Valorant Strategist & Streamer',
      bio: 'Radiant peak IGL & content creator. Get live VOD reviews, aim routine coaching, or chat about building a gaming channel.',
      description: 'Over 450K subscribers across YouTube and Twitch. Available evenings for 1-on-1 squad talk.',
      avatarUrl: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=500&h=500&fit=crop&crop=faces',
      coverUrl: 'https://images.unsplash.com/photo-1542751371-adc38448a05e?w=1200&h=400&fit=crop',
      languages: ['English', 'Hindi', 'Punjabi'],
      categories: ['gaming', 'entertainment'],
      coinsPerMinute: 10,
      isOnline: true,
      isFeatured: true,
      isTrending: false,
      isVerified: true,
      rating: 4.78,
      totalCalls: 820,
      totalReviews: 311,
      popularityScore: 910,
      city: 'Chandigarh',
      status: InfluencerApprovalStatus.APPROVED,
    },
    {
      email: 'meera@callora.app',
      phone: '+919111100004',
      username: 'meerastyles',
      stageName: 'Meera Iyer',
      tagline: 'Celebrity Stylist & Beauty Director',
      bio: 'Wardrobe overhauls, wedding styling, skincare routines, and red-carpet look breakdowns—live on video.',
      description: 'Styled campaigns for leading Indian and global fashion houses over the past decade.',
      avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=500&h=500&fit=crop&crop=faces',
      coverUrl: 'https://images.unsplash.com/photo-1483985988355-763728e1935b?w=1200&h=400&fit=crop',
      languages: ['English', 'Tamil', 'Hindi'],
      categories: ['beauty-fashion', 'lifestyle'],
      coinsPerMinute: 50,
      isOnline: true,
      isFeatured: true,
      isTrending: true,
      isVerified: true,
      rating: 4.95,
      totalCalls: 265,
      totalReviews: 98,
      popularityScore: 890,
      city: 'Chennai',
      status: InfluencerApprovalStatus.APPROVED,
    },
    {
      email: 'dev@callora.app',
      phone: '+919111100005',
      username: 'devsound',
      stageName: 'Dev Sen',
      tagline: 'Playback Singer & Music Producer',
      bio: 'Live vocal critique, songwriting jams, or indie music release roadmaps. Grab a mic and let’s create.',
      description: 'Composer & vocalist featured on chart-topping indie albums with 20M+ streams.',
      avatarUrl: 'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?w=500&h=500&fit=crop&crop=faces',
      coverUrl: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=1200&h=400&fit=crop',
      languages: ['English', 'Hindi', 'Bengali'],
      categories: ['music', 'entertainment'],
      coinsPerMinute: 35,
      isOnline: false,
      isFeatured: false,
      isTrending: true,
      isVerified: true,
      rating: 4.88,
      totalCalls: 310,
      totalReviews: 142,
      popularityScore: 830,
      city: 'Kolkata',
      status: InfluencerApprovalStatus.APPROVED,
    },
    {
      email: 'priya@callora.app',
      phone: '+919111100006',
      username: 'priyaventures',
      stageName: 'Priya Menon',
      tagline: 'Angel Investor & Executive Coach',
      bio: 'High-impact pitch deck teardowns, GTM clarity, and Series A readiness calls for ambitious founders.',
      description: 'Invested in 30+ consumer and B2B startups across India and Southeast Asia.',
      avatarUrl: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=500&h=500&fit=crop&crop=faces',
      coverUrl: 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?w=1200&h=400&fit=crop',
      languages: ['English', 'Hindi'],
      categories: ['business', 'motivation'],
      coinsPerMinute: 100,
      isOnline: true,
      isFeatured: true,
      isTrending: true,
      isVerified: true,
      rating: 4.98,
      totalCalls: 148,
      totalReviews: 67,
      popularityScore: 950,
      city: 'Mumbai',
      status: InfluencerApprovalStatus.APPROVED,
    },
    {
      email: 'rohan@callora.app',
      phone: '+919111100007',
      username: 'rohanroams',
      stageName: 'Rohan Joshi',
      tagline: 'Travel Filmmaker & Expedition Host',
      bio: 'Plan epic Ladakh, Japan, or Europe itineraries on a real budget—plus gear advice for cinematic travel reels.',
      description: 'Visited 54 countries creating visual documentaries for National Geographic & Sony Alpha.',
      avatarUrl: 'https://images.unsplash.com/photo-1492562080023-ab3db95bfbce?w=500&h=500&fit=crop&crop=faces',
      coverUrl: 'https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?w=1200&h=400&fit=crop',
      languages: ['English', 'Hindi', 'Marathi'],
      categories: ['travel', 'lifestyle'],
      coinsPerMinute: 20,
      isOnline: true,
      isFeatured: false,
      isTrending: false,
      isVerified: true,
      rating: 4.76,
      totalCalls: 290,
      totalReviews: 88,
      popularityScore: 760,
      city: 'Pune',
      status: InfluencerApprovalStatus.APPROVED,
    },
    {
      email: 'zoya@callora.app',
      phone: '+919111100008',
      username: 'zoyalaughs',
      stageName: 'Zoya Khan',
      tagline: 'Stand-up Comedian & Roast Master',
      bio: 'Need a birthday surprise roast, comedy set punch-up, or just a hilarious 10-minute pick-me-up? Call in!',
      description: 'Touring comic featured on major streaming specials with 1M+ followers.',
      avatarUrl: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=500&h=500&fit=crop&crop=faces',
      coverUrl: 'https://images.unsplash.com/photo-1516450360452-9312f5e86fc7?w=1200&h=400&fit=crop',
      languages: ['English', 'Hindi', 'Urdu'],
      categories: ['comedy', 'entertainment'],
      coinsPerMinute: 45,
      isOnline: false,
      isFeatured: false,
      isTrending: true,
      isVerified: true,
      rating: 4.91,
      totalCalls: 380,
      totalReviews: 155,
      popularityScore: 870,
      city: 'Delhi',
      status: InfluencerApprovalStatus.APPROVED,
    },
    {
      email: 'siddharth@callora.app',
      phone: '+919111100009',
      username: 'sidmentors',
      stageName: 'Siddharth Rao',
      tagline: 'IIT/IIM Career & Interview Mentor',
      bio: 'Mock interviews, resume makeovers, and study plans for competitive exams & global masters admissions.',
      description: 'Guided 1,200+ students into top universities and FAANG engineering roles.',
      avatarUrl: 'https://images.unsplash.com/photo-1560250097-0b93528c311a?w=500&h=500&fit=crop&crop=faces',
      coverUrl: 'https://images.unsplash.com/photo-1456513080510-7bf3a84b82f8?w=1200&h=400&fit=crop',
      languages: ['English', 'Hindi', 'Telugu'],
      categories: ['education', 'motivation'],
      coinsPerMinute: 30,
      isOnline: true,
      isFeatured: false,
      isTrending: false,
      isVerified: true,
      rating: 4.82,
      totalCalls: 495,
      totalReviews: 189,
      popularityScore: 800,
      city: 'Hyderabad',
      status: InfluencerApprovalStatus.APPROVED,
    },
    {
      email: 'tara@callora.app',
      phone: '+919111100010',
      username: 'taracreates',
      stageName: 'Tara Deshmukh',
      tagline: 'Digital Artist & Emerging Creator',
      bio: 'Just applied to join Callora! Excited to host live Procreate critiques and creative Q&A calls.',
      description: 'Illustrator and visual storyteller waiting for admin verification.',
      avatarUrl: 'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=500&h=500&fit=crop&crop=faces',
      coverUrl: 'https://images.unsplash.com/photo-1513364776144-60967b0f800f?w=1200&h=400&fit=crop',
      languages: ['English', 'Marathi'],
      categories: ['education', 'lifestyle'],
      coinsPerMinute: 20,
      isOnline: false,
      isFeatured: false,
      isTrending: false,
      isVerified: false,
      rating: 0,
      totalCalls: 0,
      totalReviews: 0,
      popularityScore: 100,
      city: 'Pune',
      status: InfluencerApprovalStatus.PENDING,
    },
  ];

  const createdInfluencers: Record<string, { id: string; userId: string; coinsPerMinute: number }> = {};

  for (const inf of influencersSeed) {
    const user = await prisma.user.upsert({
      where: { email: inf.email },
      update: {},
      create: {
        email: inf.email,
        phone: inf.phone,
        passwordHash: demoPass,
        emailVerified: true,
        phoneVerified: true,
        roleId: roleMap[RoleName.INFLUENCER],
        referralCode: inf.username.toUpperCase().slice(0, 10),
        profile: {
          create: {
            fullName: inf.stageName,
            displayName: inf.stageName,
            avatarUrl: inf.avatarUrl,
            bio: inf.tagline,
            city: inf.city,
            country: 'India',
            language: inf.languages[0],
          },
        },
        wallet: { create: { balanceCoins: 0 } },
      },
    });

    const influencer = await prisma.influencer.upsert({
      where: { username: inf.username },
      update: {},
      create: {
        userId: user.id,
        username: inf.username,
        approvalStatus: inf.status,
        approvedById: inf.status === InfluencerApprovalStatus.APPROVED ? adminUser.id : null,
        approvedAt: inf.status === InfluencerApprovalStatus.APPROVED ? new Date(Date.now() - 86400000 * 30) : null,
        isVerified: inf.isVerified,
        isFeatured: inf.isFeatured,
        isTrending: inf.isTrending,
        isActive: true,
        isOnline: inf.isOnline,
        isAvailable: true,
        inCall: false,
        lastOnlineAt: new Date(),
        coinsPerMinute: inf.coinsPerMinute,
        minCallMinutes: 1,
        maxCallMinutes: 60,
        totalCalls: inf.totalCalls,
        completedCalls: Math.floor(inf.totalCalls * 0.92),
        missedCalls: Math.floor(inf.totalCalls * 0.08),
        averageRating: inf.rating,
        totalReviews: inf.totalReviews,
        popularityScore: inf.popularityScore,
        profile: {
          create: {
            stageName: inf.stageName,
            tagline: inf.tagline,
            bio: inf.bio,
            description: inf.description,
            avatarUrl: inf.avatarUrl,
            coverUrl: inf.coverUrl,
            languages: inf.languages,
            city: inf.city,
            country: 'India',
            socialLinks: {
              instagram: `https://instagram.com/${inf.username}`,
              youtube: `https://youtube.com/@${inf.username}`,
              twitter: `https://x.com/${inf.username}`,
            },
          },
        },
      },
    });

    createdInfluencers[inf.username] = { id: influencer.id, userId: user.id, coinsPerMinute: influencer.coinsPerMinute };

    // Link categories
    for (let i = 0; i < inf.categories.length; i++) {
      const catId = categoryMap[inf.categories[i]];
      if (catId) {
        await prisma.influencerCategory.upsert({
          where: { influencerId_categoryId: { influencerId: influencer.id, categoryId: catId } },
          update: {},
          create: { influencerId: influencer.id, categoryId: catId, isPrimary: i === 0 },
        });
      }
    }

    // Seed default weekly availability Mon-Sat
    const existingAvail = await prisma.influencerAvailability.count({ where: { influencerId: influencer.id } });
    if (existingAvail === 0) {
      await prisma.influencerAvailability.createMany({
        data: [1, 2, 3, 4, 5, 6].map((day) => ({
          influencerId: influencer.id,
          dayOfWeek: day,
          startTime: '10:00',
          endTime: '22:00',
          timezone: 'Asia/Kolkata',
          isActive: true,
        })),
      });
    }

    // Seed pricing history
    const existingHist = await prisma.influencerPricingHistory.count({ where: { influencerId: influencer.id } });
    if (existingHist === 0) {
      await prisma.influencerPricingHistory.create({
        data: {
          influencerId: influencer.id,
          previousRate: Math.max(10, inf.coinsPerMinute - 5),
          newRate: inf.coinsPerMinute,
          minCallMinutes: 1,
          maxCallMinutes: 60,
          changedByUserId: user.id,
          reason: 'Initial creator rate setup',
        },
      });
    }

    // Seed sample gallery media
    const existingMedia = await prisma.influencerMedia.count({ where: { influencerId: influencer.id } });
    if (existingMedia === 0) {
      await prisma.influencerMedia.createMany({
        data: [
          { influencerId: influencer.id, type: 'IMAGE', url: inf.coverUrl, caption: 'Behind the scenes', sortOrder: 1 },
          { influencerId: influencer.id, type: 'IMAGE', url: inf.avatarUrl, caption: 'Studio portrait', sortOrder: 2 },
        ],
      });
    }
  }

  // 8. Seed sample completed calls, earnings, reviews, bank account & payout for rich dashboards
  const rahul = createdInfluencers['rahulbuilds'];
  const existingCall = await prisma.videoCall.findUnique({ where: { roomName: 'callora-seed-call-001' } });
  if (rahul && !existingCall) {
    const start1 = new Date(Date.now() - 86400000 * 2);
    const end1 = new Date(start1.getTime() + 60000 * 6);
    const call1 = await prisma.videoCall.create({
      data: {
        roomName: 'callora-seed-call-001',
        userId: demoUser.id,
        influencerId: rahul.id,
        status: CallStatus.COMPLETED,
        idempotencyKey: 'seed-call-1',
        agreedCoinsPerMinute: 25,
        billingIntervalSeconds: 60,
        platformCommissionPct: 30,
        coinAccountingValueInr: 0.8,
        estimatedMaxMinutes: 24,
        requestedAt: new Date(start1.getTime() - 15000),
        acceptedAt: new Date(start1.getTime() - 5000),
        connectedAt: start1,
        lastBilledAt: end1,
        endedAt: end1,
        endedByUserId: demoUser.id,
        endReason: 'USER_ENDED',
        billableSeconds: 360,
        totalIntervalsBilled: 6,
        totalCoinsCharged: 150,
        influencerCoinsEarned: 105,
        platformCoinsEarned: 45,
      },
    });

    await prisma.influencerEarning.create({
      data: {
        influencerId: rahul.id,
        callId: call1.id,
        grossCoins: 150,
        platformPct: 30,
        platformCoins: 45,
        netCoins: 105,
        coinValueInr: 0.8,
        grossAmountInr: 120,
        platformFeeInr: 36,
        netAmountInr: 84,
        isSettled: false,
      },
    });

    await prisma.review.create({
      data: {
        callId: call1.id,
        userId: demoUser.id,
        influencerId: rahul.id,
        rating: 5,
        comment: 'Incredible feedback on my SaaS landing page and pricing. Worth every single coin!',
      },
    });

    const bank = await prisma.bankAccount.create({
      data: {
        influencerId: rahul.id,
        accountHolderName: 'Rahul Nair',
        bankName: 'HDFC Bank',
        accountNumberLast4: '4821',
        accountNumberEnc: 'SEED_ENCRYPTED_PLACEHOLDER',
        ifscCode: 'HDFC0001234',
        upiId: 'rahulnair@okhdfcbank',
        panNumberLast4: '123F',
        kycVerified: true,
        isPrimary: true,
      },
    });

    await prisma.influencerPayout.create({
      data: {
        influencerId: rahul.id,
        bankAccountId: bank.id,
        coinsRequested: 1000,
        amountInr: 800,
        tdsInr: 80,
        netPayoutInr: 720,
        status: PayoutStatus.PENDING,
        requestedAt: new Date(Date.now() - 86400000),
      },
    });
  }

  // Second call for richer analytics
  const ananya = createdInfluencers['ananyafit'];
  const existingCall2 = await prisma.videoCall.findUnique({ where: { roomName: 'callora-seed-call-002' } });
  if (ananya && !existingCall2) {
    const start2 = new Date(Date.now() - 86400000 * 4);
    const end2 = new Date(start2.getTime() + 60000 * 10);
    const call2 = await prisma.videoCall.create({
      data: {
        roomName: 'callora-seed-call-002',
        userId: demoUser2.id,
        influencerId: ananya.id,
        status: CallStatus.COMPLETED,
        idempotencyKey: 'seed-call-2',
        agreedCoinsPerMinute: 15,
        billingIntervalSeconds: 60,
        platformCommissionPct: 30,
        coinAccountingValueInr: 0.8,
        estimatedMaxMinutes: 23,
        requestedAt: new Date(start2.getTime() - 10000),
        acceptedAt: new Date(start2.getTime() - 3000),
        connectedAt: start2,
        lastBilledAt: end2,
        endedAt: end2,
        endedByUserId: demoUser2.id,
        endReason: 'USER_ENDED',
        billableSeconds: 600,
        totalIntervalsBilled: 10,
        totalCoinsCharged: 150,
        influencerCoinsEarned: 105,
        platformCoinsEarned: 45,
      },
    });
    await prisma.influencerEarning.create({
      data: {
        influencerId: ananya.id,
        callId: call2.id,
        grossCoins: 150,
        platformPct: 30,
        platformCoins: 45,
        netCoins: 105,
        coinValueInr: 0.8,
        grossAmountInr: 120,
        platformFeeInr: 36,
        netAmountInr: 84,
        isSettled: true,
        settledAt: new Date(Date.now() - 86400000),
      },
    });
    await prisma.review.create({
      data: {
        callId: call2.id,
        userId: demoUser2.id,
        influencerId: ananya.id,
        rating: 5,
        comment: 'Fixed my squat form live in 10 minutes! Super friendly and knowledgeable.',
      },
    });
  }

  console.log('✅ Seed completed!');
  console.log('   Admin:      admin@callora.app / Admin@1234');
  console.log('   User:       arjun@callora.app / Demo@1234 (600 coins)');
  console.log('   Influencer: rahul@callora.app / Demo@1234 (25 coins/min)');
  console.log('   Influencer: ananya@callora.app / Demo@1234 (15 coins/min)');
  console.log('   Influencer: priya@callora.app / Demo@1234 (100 coins/min)');
  console.log('   Pending:    tara@callora.app / Demo@1234 (awaiting admin approval)');
}

main()
  .catch((e) => {
    console.error('Seed error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
