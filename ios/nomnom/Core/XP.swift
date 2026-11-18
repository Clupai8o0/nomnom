import Foundation

/// What the next log is worth, so the buttons can say so before you tap.
/// Mirrors the day rule in lib/services/progress.ts: 10 per meal up to five,
/// 10 for a weigh-in, and 10 more on a day with both. The server stays the
/// judge; this is only the preview, and it is 0 when a log would earn nothing.
enum XP
{
    private static let mealsThatCount = 5

    private static func todayCounts(_ today: TodayView?) -> (meals: Int, weighed: Bool)
    {
        let day = today?.progress.last7.last
        return (day?.meals ?? 0, day?.weighed ?? false)
    }

    static func nextMeal(_ today: TodayView?) -> Int
    {
        let (meals, weighed) = todayCounts(today)
        if meals >= mealsThatCount {
            return 0
        }
        return 10 + (meals == 0 && weighed ? 10 : 0)
    }

    static func nextWeigh(_ today: TodayView?) -> Int
    {
        let (meals, weighed) = todayCounts(today)
        if weighed {
            return 0
        }
        return 10 + (meals >= 1 ? 10 : 0)
    }
}
