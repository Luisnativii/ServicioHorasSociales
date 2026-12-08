package horas

func CategoryLabel(code string) string {
	switch code {
	case "HABILIDADES_BLANDAS":
		return "Habilidades blandas"
	case "TERRITORIO":
		return "Territorio"
	case "PROFESIONALIZANTES":
		return "Profesionalizantes"
	default:
		return ""
	}
}

func DisplayCategory(code *string) string {
	if code != nil {
		if label := CategoryLabel(*code); label != "" {
			return label
		}
	}
	return "Sin clasificar"
}
