import Foundation

// The wire contract, mirrored from lib/contract.ts at the repo root.
// That file is the source of truth: change it first, then this one to match.
// Every route lives under /api/v1 and answers JSON. Errors are ApiErrorBody.

struct ApiErrorBody: Decodable
{
    struct Inner: Decodable
    {
        let code: String
        let message: String
    }
    let error: Inner
}

/// A JPEG, already downscaled on the phone.
struct PhotoInput: Codable, Hashable
{
    var imageBase64: String
    var mediaType: String = "image/jpeg"
}

// MARK: meals

struct MealOption: Codable, Hashable
{
    var label: String
    var kcalDelta: Int
}

/// One multiple-choice question that pins the number down. Each option carries
/// the calories it adds or removes, so answering is arithmetic, not a model call.
/// `defaultIndex` is the option that matches the estimate as pictured (delta 0).
struct MealQuestion: Codable, Hashable, Identifiable
{
    var id: String
    var text: String
    var options: [MealOption]
    var defaultIndex: Int
}

struct DraftItem: Codable, Hashable
{
    var name: String
    var kcal: Int
}

/// What the model saw. Not stored: the phone holds it while you answer, then
/// sends it back with your choices. `isFood == false` means no food in the photo.
struct MealDraft: Codable, Hashable
{
    var isFood: Bool
    var title: String
    var estimateKcal: Int
    var items: [DraftItem]
    var questions: [MealQuestion]
}

/// POST /meals/analyze. A photo with an optional note, or a note alone.
/// Encoded with only the keys that are set: the note-only shape is strict on the server.
struct AnalyzeMealRequest: Encodable
{
    var photo: PhotoInput?
    var note: String?

    enum CodingKeys: String, CodingKey
    {
        case imageBase64, mediaType, note
    }

    func encode(to encoder: Encoder) throws
    {
        var c = encoder.container(keyedBy: CodingKeys.self)
        if let photo {
            try c.encode(photo.imageBase64, forKey: .imageBase64)
            try c.encode(photo.mediaType, forKey: .mediaType)
        }
        try c.encodeIfPresent(note, forKey: .note)
    }
}

/// POST /meals. `choices[i]` is the option index picked for `draft.questions[i]`.
/// `kcalOverride` replaces the arithmetic. `clientRequestId` makes a retried tap log once.
struct LogMealRequest: Encodable
{
    var draft: MealDraft
    var choices: [Int]
    var kcalOverride: Int?
    var occurredAt: String
    var clientRequestId: String

    enum CodingKeys: String, CodingKey
    {
        case draft, choices, kcalOverride, occurredAt, clientRequestId
    }

    func encode(to encoder: Encoder) throws
    {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(draft, forKey: .draft)
        try c.encode(choices, forKey: .choices)
        // The server wants an explicit null, not a missing key.
        try c.encode(kcalOverride, forKey: .kcalOverride)
        try c.encode(occurredAt, forKey: .occurredAt)
        try c.encode(clientRequestId, forKey: .clientRequestId)
    }
}

struct MealAnswer: Codable, Hashable
{
    var question: String
    var answer: String
}

struct Meal: Codable, Hashable, Identifiable
{
    var id: String
    var title: String
    var kcal: Int
    var occurredAt: String
    var localDate: String
    var answers: [MealAnswer]
}

/// PATCH /meals/:id. Fix the title or the number.
struct UpdateMealRequest: Encodable
{
    var title: String?
    var kcal: Int?
}

struct OkResponse: Decodable
{
    let ok: Bool
}

// MARK: weight

/// POST /weight/read. What the scale says, in kg. `kg` is nil when no number could be read.
struct WeightReading: Codable, Hashable
{
    var kg: Double?
    var shownAs: String?
}

/// POST /weight. Several in a day: the last one counts.
struct LogWeightRequest: Encodable
{
    var kg: Double
    var fromPhoto: Bool
    var measuredAt: String
    var clientRequestId: String
}

struct WeighIn: Codable, Hashable, Identifiable
{
    var id: String
    var kg: Double
    var measuredAt: String
    var localDate: String
}

// MARK: progress (the game). It rewards logging, never eating.

enum StreakState: String, Codable
{
    case UNSTARTED, ACTIVE, AT_RISK, BROKEN
}

struct DayMark: Codable, Hashable
{
    var date: String
    var meals: Int
    var weighed: Bool
}

struct Progress: Codable, Hashable
{
    var streakDays: Int
    var streakState: StreakState
    var bestStreak: Int
    var totalXp: Int
    var level: Int
    var xpIntoLevel: Int
    var xpForLevel: Int
    /// Oldest first, ending today.
    var last7: [DayMark]
}

/// Returned by every logging call so the phone can play the moment.
struct Reward: Codable, Hashable
{
    var xpGained: Int
    var leveledUp: Bool
    var streakExtended: Bool
    var line: String
    var progress: Progress
}

struct LogMealResponse: Decodable
{
    var meal: Meal
    var reward: Reward
}

struct LogWeightResponse: Decodable
{
    var weighIn: WeighIn
    var reward: Reward
}

// MARK: today

/// GET /today. Everything the home screen shows, in one call.
struct TodayView: Codable, Hashable
{
    var date: String
    /// Newest first.
    var meals: [Meal]
    var kcal: Int
    var targetKcal: Int?
    /// Goal is "Just track": hide the target and don't invite setting one.
    var justTracking: Bool
    var weighIn: WeighIn?
    var weekChangeKg: Double?
    var progress: Progress
}

// MARK: settings

/// PUT /target. Below the floor it is refused unless `setByClinician` is true.
struct SetTargetRequest: Encodable
{
    var kcal: Int
    var setByClinician: Bool?
}

struct TargetResponse: Decodable
{
    var targetKcal: Int
}

// MARK: about you (a suggested target). Maths in lib/services/recommend.ts.

enum Sex: String, Codable, CaseIterable
{
    case FEMALE, MALE, AVERAGE
}

enum Goal: String, Codable, CaseIterable
{
    case LOSE, KEEP, GAIN, TRACK
}

/// GENTLE/STEADY/FASTER go with LOSE; LEAN/FASTER with GAIN; none with KEEP or TRACK.
enum Pace: String, Codable, CaseIterable
{
    case GENTLE, STEADY, FASTER, LEAN
}

struct AboutYou: Codable, Hashable
{
    var sex: Sex
    var birthYear: Int
    var heightCm: Double
    var weightKg: Double
    /// 1 mostly sitting, 2 plus an hour's walking, 3 plus walking and sport, 4 hard physical work.
    var activity: Int
    /// Any screening answer but "None".
    var noAutoTarget: Bool
}

struct Profile: Codable, Hashable
{
    var sex: Sex
    var birthYear: Int
    var heightCm: Double
    var weightKg: Double
    var activity: Int
    var noAutoTarget: Bool
    var goal: Goal
    var pace: Pace?

    var about: AboutYou {
        AboutYou(sex: sex, birthYear: birthYear, heightCm: heightCm, weightKg: weightKg,
                 activity: activity, noAutoTarget: noAutoTarget)
    }
}

/// One goal-and-pace the user may pick, with its number.
struct TargetOption: Codable, Hashable
{
    var goal: Goal
    var pace: Pace?
    var targetKcal: Int
    var targetKj: Int
    /// Expected loss a week; nil for KEEP and GAIN. Show pace, never a date.
    var kgPerWeek: Double?
    var proteinG: Int
    var floorApplied: Bool
    var capApplied: Bool
}

enum NoTargetReason: String, Codable
{
    case NO_AUTO_TARGET, UNDER_19
}

/// POST /profile/suggest. Saves nothing. `none` set means no number at all.
struct TargetOptions: Codable, Hashable
{
    var none: NoTargetReason?
    var burnKcal: Int?
    var options: [TargetOption]
    var defaultLosePace: Pace?
}

/// GET /profile, and the answer to PUT.
struct ProfileView: Codable, Hashable
{
    var profile: Profile?
    var options: TargetOptions?
    var suggestion: TargetOption?
    var latestWeightKg: Double?
}

/// PUT /profile. `applyTarget` also sets today's target to the suggestion.
struct SaveProfileRequest: Encodable
{
    var profile: Profile
    var applyTarget: Bool

    enum CodingKeys: String, CodingKey
    {
        case sex, birthYear, heightCm, weightKg, activity, noAutoTarget, goal, pace, applyTarget
    }

    func encode(to encoder: Encoder) throws
    {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(profile.sex, forKey: .sex)
        try c.encode(profile.birthYear, forKey: .birthYear)
        try c.encode(profile.heightCm, forKey: .heightCm)
        try c.encode(profile.weightKg, forKey: .weightKg)
        try c.encode(profile.activity, forKey: .activity)
        try c.encode(profile.noAutoTarget, forKey: .noAutoTarget)
        try c.encode(profile.goal, forKey: .goal)
        try c.encode(profile.pace, forKey: .pace)
        try c.encode(applyTarget, forKey: .applyTarget)
    }
}

// MARK: account (/me, waitlist, delete)

enum UserRole: String, Codable
{
    case USER, ADMIN
}

enum EntitlementSource: String, Codable
{
    case STORE, COMP, ADMIN
}

struct MeUser: Codable, Hashable
{
    var id: String
    var email: String
    var name: String?
    var role: UserRole
    /// Optional so an older server's /me still decodes; nil means false.
    var emailVerified: Bool?
}

struct MePlan: Codable, Hashable
{
    var plus: Bool
    var source: EntitlementSource?
    var expiresAt: String?
}

struct MeFeature: Codable, Hashable, Identifiable
{
    var key: String
    var title: String
    var blurb: String
    var status: String
    var unlocked: Bool
    var joined: Bool

    var id: String { key }
}

struct MeAiToday: Codable, Hashable
{
    var used: Int
    var limit: Int?
}

/// GET /api/v1/me
struct MeView: Codable, Hashable
{
    var user: MeUser
    /// True when the app should offer the 6-digit email code. nil means false.
    var confirmEmail: Bool?
    var plan: MePlan
    var features: [MeFeature]
    var aiToday: MeAiToday
}

struct DeleteAccountRequest: Encodable
{
    var confirm: String
}

struct WaitlistView: Decodable
{
    var joined: [String]
}

struct JoinWaitlistRequest: Encodable
{
    var feature: String
}

struct AppleTokenRequest: Encodable
{
    var authorizationCode: String
}

struct AppleTokenResponse: Decodable
{
    var ok: Bool
    var stored: Bool
}

/// POST /api/v1/email/code
struct EmailCodeSent: Decodable
{
    var verified: Bool
    var sent: Bool
    var retryAfterSeconds: Int
}

/// POST /api/v1/email/confirm
struct ConfirmEmailRequest: Encodable
{
    var code: String
}

struct ConfirmEmailResponse: Decodable
{
    var verified: Bool
}
