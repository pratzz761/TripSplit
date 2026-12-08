export const rajasthanDemo = {
  title: "Rajasthan Trip",
  dates: "Day 1 — Day 6",
  route: [
    { place: "Delhi", modeToNext: "Train", note: "Origin · Day 1" },
    { place: "Jaipur", modeToNext: "Bus", note: "Day 2 · Ajmer added on Day 3" },
    { place: "Ajmer", modeToNext: "Cab", note: "Intermediate stop · Day 3" },
    { place: "Pushkar", modeToNext: "Bus", note: "Intermediate stop" },
    { place: "Udaipur", modeToNext: null, note: "Destination · Day 6" },
  ],
  members: [
    { name: "Aman", role: "Trip Admin", joined: "Day 1" },
    { name: "Riya", role: "Member", joined: "Day 1" },
    { name: "Karan", role: "Member", joined: "Day 1" },
    { name: "Neha", role: "Member", joined: "Day 4" },
  ],
  expenses: [
    { title: "Jaipur hotel booking", detail: "Fixed cost · Aman, Riya and Karan", amount: "₹9,000", category: "Stay" },
    { title: "Jaipur dinner", detail: "Day 2 · paid by Riya · original three members", amount: "₹2,400", category: "Food" },
    { title: "Scooter rental", detail: "Day 4 · paid by Karan · all four members", amount: "₹1,200", category: "Transport" },
  ],
} as const;
