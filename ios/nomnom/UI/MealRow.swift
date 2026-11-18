import SwiftUI

struct MealRow: View
{
    @Environment(\.palette) private var p
    @Environment(\.displayScale) private var displayScale
    let meal: Meal
    /// Only here so the row re-checks for its photo after one is filed.
    let photoVersion: Int
    let action: () -> Void

    @State private var image: UIImage?
    @State private var loadedVersion: Int?

    var body: some View {
        PressScale(haptic: false, action: action) {
            HStack(spacing: space(4)) {
                thumb
                VStack(alignment: .leading, spacing: 0) {
                    T(meal.title, .label).lineLimit(1)
                    T(Fmt.time(meal.occurredAt), .small, muted: true)
                }
                Spacer(minLength: 0)
                (Text(Fmt.int(meal.kcal)).foregroundStyle(p.ink).font(TypeStyle.label.font.monospacedDigit())
                 + Text(" kcal").foregroundStyle(p.inkMuted).font(TypeStyle.small.font))
            }
            .padding(.vertical, space(2))
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(meal.title), \(meal.kcal) calories")
        .accessibilityAddTraits(.isButton)
        .accessibilityIdentifier("meal-\(meal.id)")
    }

    @ViewBuilder
    private var thumb: some View {
        let shape = RoundedRectangle(cornerRadius: Radius.row, style: .continuous)
        if Photos.mealPhoto(mealId: meal.id) != nil {
            // Fades in over 150 ms once decoded, like expo-image's transition.
            ZStack {
                if let image {
                    Image(uiImage: image)
                        .resizable()
                        .scaledToFill()
                        .transition(.opacity)
                }
            }
            .frame(width: 56, height: 56)
            .clipShape(shape)
            .task(id: photoVersion) {
                await loadThumb()
            }
        } else {
            shape.fill(p.sunk)
                .frame(width: 56, height: 56)
                .overlay(Mark(size: 22, color: p.inkMuted))
        }
    }

    private func loadThumb() async
    {
        guard loadedVersion != photoVersion || image == nil,
              let url = Photos.mealPhoto(mealId: meal.id)
        else {
            return
        }
        let loaded = await Photos.preview(contentsOf: url, maxPixel: 56 * displayScale * 4 / 3)
        loadedVersion = photoVersion
        withAnimation(.easeInOut(duration: 0.15)) {
            image = loaded
        }
    }
}
