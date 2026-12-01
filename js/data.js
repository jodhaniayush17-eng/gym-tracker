/* Built-in exercise library, muscle names and default bro-split presets. */

const MUSCLES = {
  chest: 'Chest',
  shoulders: 'Shoulders',
  traps: 'Traps',
  biceps: 'Biceps',
  triceps: 'Triceps',
  forearms: 'Forearms',
  abs: 'Abs',
  obliques: 'Obliques',
  upperback: 'Upper Back',
  lats: 'Lats',
  lowerback: 'Lower Back',
  glutes: 'Glutes',
  quads: 'Quads',
  hamstrings: 'Hamstrings',
  adductors: 'Adductors',
  calves: 'Calves',
};

const EQUIPMENT = {
  barbell: 'Barbell',
  dumbbell: 'Dumbbell',
  machine: 'Machine',
  cable: 'Cable',
  smith: 'Smith',
  bodyweight: 'Bodyweight',
  other: 'Other',
};

const CARDIO_TYPES = [
  'Treadmill', 'Running (outdoor)', 'Walking', 'Cycling', 'Stationary Bike',
  'Elliptical', 'Stair Climber', 'Rowing Machine', 'Skipping', 'Swimming', 'Other',
];

// [id, name, equipment, primary[], secondary[], unit?]   unit 'sec' = timed hold
const EXERCISE_ROWS = [
  // Chest
  ['bb_bench', 'Barbell Bench Press', 'barbell', ['chest'], ['triceps', 'shoulders']],
  ['db_bench', 'Dumbbell Bench Press', 'dumbbell', ['chest'], ['triceps', 'shoulders']],
  ['incline_bb', 'Incline Barbell Press', 'barbell', ['chest'], ['shoulders', 'triceps']],
  ['incline_db', 'Incline Dumbbell Press', 'dumbbell', ['chest'], ['shoulders', 'triceps']],
  ['decline_bench', 'Decline Bench Press', 'barbell', ['chest'], ['triceps']],
  ['machine_chest', 'Machine Chest Press', 'machine', ['chest'], ['triceps', 'shoulders']],
  ['smith_incline', 'Smith Incline Press', 'smith', ['chest'], ['shoulders', 'triceps']],
  ['pec_deck', 'Pec Deck Fly', 'machine', ['chest'], ['shoulders']],
  ['cable_fly', 'Cable Crossover', 'cable', ['chest'], ['shoulders']],
  ['db_fly', 'Dumbbell Fly', 'dumbbell', ['chest'], ['shoulders']],
  ['pushup', 'Push-Up', 'bodyweight', ['chest'], ['triceps', 'shoulders', 'abs']],
  ['chest_dips', 'Chest Dips', 'bodyweight', ['chest'], ['triceps', 'shoulders']],
  // Back
  ['deadlift', 'Deadlift', 'barbell', ['lowerback', 'glutes', 'hamstrings'], ['traps', 'lats', 'forearms', 'quads']],
  ['pullup', 'Pull-Up', 'bodyweight', ['lats'], ['biceps', 'upperback']],
  ['lat_pulldown', 'Lat Pulldown', 'cable', ['lats'], ['biceps', 'upperback']],
  ['close_pulldown', 'Close-Grip Pulldown', 'cable', ['lats'], ['biceps', 'upperback']],
  ['bb_row', 'Barbell Row', 'barbell', ['lats', 'upperback'], ['biceps', 'lowerback', 'shoulders']],
  ['db_row', 'One-Arm Dumbbell Row', 'dumbbell', ['lats', 'upperback'], ['biceps']],
  ['seated_row', 'Seated Cable Row', 'cable', ['upperback', 'lats'], ['biceps', 'shoulders']],
  ['tbar_row', 'T-Bar Row', 'barbell', ['upperback', 'lats'], ['biceps', 'lowerback']],
  ['machine_row', 'Machine Row', 'machine', ['upperback', 'lats'], ['biceps']],
  ['straight_pulldown', 'Straight-Arm Pulldown', 'cable', ['lats'], ['triceps']],
  ['hyperext', 'Back Extension', 'bodyweight', ['lowerback'], ['glutes', 'hamstrings']],
  ['bb_shrug', 'Barbell Shrug', 'barbell', ['traps'], ['forearms']],
  ['db_shrug', 'Dumbbell Shrug', 'dumbbell', ['traps'], ['forearms']],
  // Shoulders
  ['ohp', 'Overhead Press', 'barbell', ['shoulders'], ['triceps', 'traps']],
  ['db_shoulder_press', 'Dumbbell Shoulder Press', 'dumbbell', ['shoulders'], ['triceps']],
  ['machine_shoulder_press', 'Machine Shoulder Press', 'machine', ['shoulders'], ['triceps']],
  ['arnold_press', 'Arnold Press', 'dumbbell', ['shoulders'], ['triceps']],
  ['lateral_raise', 'Dumbbell Lateral Raise', 'dumbbell', ['shoulders'], ['traps']],
  ['cable_lateral', 'Cable Lateral Raise', 'cable', ['shoulders'], []],
  ['machine_lateral', 'Machine Lateral Raise', 'machine', ['shoulders'], []],
  ['front_raise', 'Front Raise', 'dumbbell', ['shoulders'], []],
  ['rear_delt_fly', 'Rear Delt Fly', 'dumbbell', ['shoulders'], ['upperback']],
  ['reverse_pec_deck', 'Reverse Pec Deck', 'machine', ['shoulders'], ['upperback']],
  ['face_pull', 'Face Pull', 'cable', ['shoulders', 'upperback'], ['traps']],
  ['upright_row', 'Upright Row', 'barbell', ['shoulders', 'traps'], ['biceps']],
  // Biceps
  ['bb_curl', 'Barbell Curl', 'barbell', ['biceps'], ['forearms']],
  ['db_curl', 'Dumbbell Curl', 'dumbbell', ['biceps'], ['forearms']],
  ['hammer_curl', 'Hammer Curl', 'dumbbell', ['biceps', 'forearms'], []],
  ['preacher_curl', 'Preacher Curl', 'machine', ['biceps'], []],
  ['cable_curl', 'Cable Curl', 'cable', ['biceps'], ['forearms']],
  ['incline_curl', 'Incline Dumbbell Curl', 'dumbbell', ['biceps'], []],
  ['concentration_curl', 'Concentration Curl', 'dumbbell', ['biceps'], []],
  // Triceps
  ['pushdown', 'Triceps Pushdown', 'cable', ['triceps'], []],
  ['rope_pushdown', 'Rope Pushdown', 'cable', ['triceps'], []],
  ['skullcrusher', 'Skull Crusher', 'barbell', ['triceps'], []],
  ['overhead_db_ext', 'Overhead Dumbbell Extension', 'dumbbell', ['triceps'], []],
  ['overhead_cable_ext', 'Overhead Cable Extension', 'cable', ['triceps'], []],
  ['close_grip_bench', 'Close-Grip Bench Press', 'barbell', ['triceps'], ['chest', 'shoulders']],
  ['bench_dips', 'Bench Dips', 'bodyweight', ['triceps'], ['chest', 'shoulders']],
  ['machine_dip', 'Machine Dip', 'machine', ['triceps'], ['chest']],
  // Forearms
  ['wrist_curl', 'Wrist Curl', 'barbell', ['forearms'], []],
  ['reverse_curl', 'Reverse Curl', 'barbell', ['forearms'], ['biceps']],
  // Legs
  ['squat', 'Barbell Squat', 'barbell', ['quads', 'glutes'], ['hamstrings', 'lowerback', 'adductors']],
  ['front_squat', 'Front Squat', 'barbell', ['quads'], ['glutes', 'abs']],
  ['leg_press', 'Leg Press', 'machine', ['quads', 'glutes'], ['hamstrings', 'adductors']],
  ['hack_squat', 'Hack Squat', 'machine', ['quads'], ['glutes']],
  ['smith_squat', 'Smith Machine Squat', 'smith', ['quads', 'glutes'], ['hamstrings']],
  ['goblet_squat', 'Goblet Squat', 'dumbbell', ['quads', 'glutes'], ['adductors']],
  ['lunges', 'Dumbbell Lunges', 'dumbbell', ['quads', 'glutes'], ['hamstrings']],
  ['bulgarian_split', 'Bulgarian Split Squat', 'dumbbell', ['quads', 'glutes'], ['hamstrings']],
  ['leg_extension', 'Leg Extension', 'machine', ['quads'], []],
  ['rdl', 'Romanian Deadlift', 'barbell', ['hamstrings', 'glutes'], ['lowerback']],
  ['lying_leg_curl', 'Lying Leg Curl', 'machine', ['hamstrings'], ['calves']],
  ['seated_leg_curl', 'Seated Leg Curl', 'machine', ['hamstrings'], []],
  ['hip_thrust', 'Hip Thrust', 'barbell', ['glutes'], ['hamstrings']],
  ['adductor_machine', 'Adductor Machine', 'machine', ['adductors'], []],
  ['abductor_machine', 'Abductor Machine', 'machine', ['glutes'], []],
  ['standing_calf', 'Standing Calf Raise', 'machine', ['calves'], []],
  ['seated_calf', 'Seated Calf Raise', 'machine', ['calves'], []],
  ['legpress_calf', 'Calf Press on Leg Press', 'machine', ['calves'], []],
  // Abs
  ['crunch', 'Crunch', 'bodyweight', ['abs'], []],
  ['cable_crunch', 'Cable Crunch', 'cable', ['abs'], ['obliques']],
  ['hanging_leg_raise', 'Hanging Leg Raise', 'bodyweight', ['abs'], ['obliques', 'forearms']],
  ['leg_raise', 'Lying Leg Raise', 'bodyweight', ['abs'], []],
  ['decline_situp', 'Decline Sit-Up', 'bodyweight', ['abs'], ['obliques']],
  ['ab_wheel', 'Ab Wheel Rollout', 'other', ['abs'], ['lats', 'shoulders']],
  ['bicycle_crunch', 'Bicycle Crunch', 'bodyweight', ['abs', 'obliques'], []],
  ['russian_twist', 'Russian Twist', 'bodyweight', ['obliques'], ['abs']],
  ['woodchopper', 'Cable Woodchopper', 'cable', ['obliques'], ['abs', 'shoulders']],
  ['plank', 'Plank', 'bodyweight', ['abs'], ['obliques', 'shoulders'], 'sec'],
  ['side_plank', 'Side Plank', 'bodyweight', ['obliques'], ['abs'], 'sec'],
];

const BUILTIN_EXERCISES = Object.fromEntries(
  EXERCISE_ROWS.map(([id, name, equipment, primary, secondary, unit]) => [
    id, { id, name, equipment, primary, secondary, unit: unit || 'reps' },
  ])
);

// Bro split: one main muscle group per day. Sun = 0 ... Sat = 6 (JS getDay order)
const DEFAULT_PRESETS = {
  chest: {
    id: 'chest', name: 'Chest Day', items: [
      { exId: 'bb_bench', sets: 4, reps: 8 },
      { exId: 'incline_db', sets: 3, reps: 10 },
      { exId: 'machine_chest', sets: 3, reps: 10 },
      { exId: 'pec_deck', sets: 3, reps: 12 },
      { exId: 'chest_dips', sets: 3, reps: 10 },
    ],
  },
  back: {
    id: 'back', name: 'Back Day', items: [
      { exId: 'lat_pulldown', sets: 4, reps: 10 },
      { exId: 'bb_row', sets: 4, reps: 8 },
      { exId: 'seated_row', sets: 3, reps: 10 },
      { exId: 'db_row', sets: 3, reps: 10 },
      { exId: 'straight_pulldown', sets: 3, reps: 12 },
      { exId: 'hyperext', sets: 3, reps: 12 },
    ],
  },
  shoulders: {
    id: 'shoulders', name: 'Shoulder Day', items: [
      { exId: 'ohp', sets: 4, reps: 8 },
      { exId: 'db_shoulder_press', sets: 3, reps: 10 },
      { exId: 'lateral_raise', sets: 4, reps: 12 },
      { exId: 'reverse_pec_deck', sets: 3, reps: 12 },
      { exId: 'face_pull', sets: 3, reps: 15 },
      { exId: 'bb_shrug', sets: 3, reps: 12 },
    ],
  },
  arms: {
    id: 'arms', name: 'Arms Day', items: [
      { exId: 'bb_curl', sets: 3, reps: 10 },
      { exId: 'pushdown', sets: 3, reps: 12 },
      { exId: 'hammer_curl', sets: 3, reps: 10 },
      { exId: 'skullcrusher', sets: 3, reps: 10 },
      { exId: 'preacher_curl', sets: 3, reps: 10 },
      { exId: 'overhead_cable_ext', sets: 3, reps: 12 },
    ],
  },
  legs: {
    id: 'legs', name: 'Leg Day', items: [
      { exId: 'squat', sets: 4, reps: 8 },
      { exId: 'leg_press', sets: 3, reps: 10 },
      { exId: 'rdl', sets: 3, reps: 10 },
      { exId: 'leg_extension', sets: 3, reps: 12 },
      { exId: 'lying_leg_curl', sets: 3, reps: 12 },
      { exId: 'standing_calf', sets: 4, reps: 15 },
    ],
  },
  abs: {
    id: 'abs', name: 'Abs + Cardio', items: [
      { exId: 'hanging_leg_raise', sets: 3, reps: 12 },
      { exId: 'cable_crunch', sets: 3, reps: 15 },
      { exId: 'russian_twist', sets: 3, reps: 20 },
      { exId: 'plank', sets: 3, reps: 60 },
    ],
  },
};

const DEFAULT_SCHEDULE = {
  1: 'chest', 2: 'back', 3: 'shoulders', 4: 'arms', 5: 'legs', 6: 'abs', 0: null,
};

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
